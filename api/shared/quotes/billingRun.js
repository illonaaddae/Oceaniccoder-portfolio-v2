// The daily maintenance billing run: for each open plan, the one step
// maintenancePlan.billingStep picks for today, applied on the quote's etag.
// The write is the claim: an email goes out only after its write wins, so
// two runs at once (the cron and a manual dispatch) never send it twice.
// A card is charged with a fixed reference per period (mnt-<planId>-<n>),
// whose payment row is created before Paystack is called, so a period is
// charged once however many runs reach it. Settling is settleMaintenance.js,
// shared with the webhook and the plan page.
// Spec: docs/superpowers/specs/2026-12-05-maintenance-billing-design.md.

const P = require("./maintenancePlan");
const { settleMaintenancePayment } = require("./settleMaintenance");

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_RECEIVED = "charge not received";

const isClientError = (err) => Boolean(err && err.status >= 400 && err.status < 500);

function createRunner(deps, today, nowIso) {
  const { repo, notify, log } = deps;
  let emailFailed = 0;

  const mailed = (label, quote) => (r) => {
    if (r && r.ok) return;
    emailFailed += 1;
    log(
      `plan-billing: ${quote.quoteNumber}: ${label} email failed: ${(r && r.error) || "unknown"}`,
    );
  };

  /**
   * Writes the plan from change(plan) if today's step for the fresh plan is
   * still `type`. Returns { quote, plan } when this run's write won, else null.
   */
  async function claim(quote, type, change) {
    let updated = null;
    const { quote: after } = await repo.updateWith(quote.id, (fresh) => {
      const current = fresh.maintenancePlan;
      if (!current || current.id !== quote.maintenancePlan.id) return null;
      const step = P.billingStep(current, today);
      if (!step || step.type !== type) return null;
      updated = change(current, step);
      return { maintenancePlan: updated };
    });
    return updated ? { quote: after, plan: updated } : null;
  }

  const startDunning = (p, period) => ({ period, since: today, reminders: 0 });

  async function missed(quote, type, reason) {
    const won = await claim(quote, type, (p, step) => ({
      ...p,
      status: p.periodsPaid > 0 ? "overdue" : p.status,
      dunning: startDunning(p, step.period),
    }));
    if (won) await notify.planMissed(won.quote, won.plan, { reason }).then(mailed("missed", quote));
    return won ? "missed" : null;
  }

  const settle = (reference) =>
    settleMaintenancePayment({
      repo,
      locks: deps.locks,
      verify: deps.verify,
      notify,
      reference,
      now: () => nowIso,
      secretKey: deps.secretKey,
    });

  async function charge(quote, step) {
    const plan = quote.maintenancePlan;
    const reference = P.autoReference(plan.id, step.period);
    let row = await repo.findPaymentByReference(reference);
    if (!row) {
      if (P.cardExpired(plan.card, today)) return missed(quote, "charge", "expired");
      let created = false;
      try {
        row = await repo.createPayment({
          kind: "maintenance",
          automatic: true,
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          planRecordId: plan.id,
          period: step.period,
          invoiceNumber: P.periodInvoiceNumber(quote.quoteNumber, plan.seq, step.period),
          clientName: quote.clientName,
          clientEmail: plan.clientEmail || quote.clientEmail,
          amountMinor: plan.amountMinor,
          amount: plan.amountMinor / 100,
          currency: plan.currency,
          method: "card",
          status: "pending",
          paystackReference: reference,
        });
        created = true;
      } catch (err) {
        if (!err || err.code !== 409) throw err;
        row = await repo.findPaymentByReference(reference); // another run made it
      }
      if (created) {
        try {
          await deps.charge({
            authorizationCode: plan.cardAuth.code,
            email: plan.cardAuth.email || plan.clientEmail || quote.clientEmail,
            amountMinor: plan.amountMinor,
            currency: plan.currency,
            reference,
            metadata: {
              kind: "maintenance",
              quoteNumber: quote.quoteNumber,
              planRecordId: plan.id,
              period: step.period,
            },
          });
        } catch (err) {
          if (!isClientError(err)) {
            // Unknown outcome (timeout, network): the row stays pending and
            // the next run asks Paystack what happened.
            log(`plan-billing: ${quote.quoteNumber}: charge ${reference}: ${err.message}`);
            return "pending";
          }
          await repo.updatePayment(row.id, {
            status: "failed",
            note: `charge: ${err.message}`.slice(0, 300),
          });
          return missed(quote, "charge", "declined");
        }
      }
    }
    if (row.status === "failed") return missed(quote, "charge", "declined");
    const result = await settle(reference);
    if (result.state === "success" || result.state === "duplicate") return "charged";
    if (result.state === "failed") return missed(quote, "charge", "declined");
    // Still pending. A charge Paystack has no record of after a day never reached it.
    if (Date.parse(nowIso) - Date.parse(row.createdAt) >= DAY_MS) {
      try {
        await deps.verify(reference);
      } catch (err) {
        if (err && (err.status === 404 || err.status === 400)) {
          await repo.updatePayment(row.id, { status: "failed", note: NOT_RECEIVED });
          return missed(quote, "charge", "declined");
        }
        throw err;
      }
    }
    return "pending";
  }

  async function plan(quote) {
    const step = P.billingStep(quote.maintenancePlan, today);
    if (!step) return null;
    switch (step.type) {
      case "end": {
        const won = await claim(quote, "end", (p) => ({
          ...p,
          status: "cancelled",
          cancelledAt: nowIso,
          cardAuth: null,
        }));
        return won ? "ended" : null;
      }
      case "stop": {
        const won = await claim(quote, "stop", (p) => ({
          ...p,
          status: "stopped",
          stoppedAt: nowIso,
          cardAuth: null,
        }));
        if (won) await notify.planStopped(won.quote, won.plan).then(mailed("stopped", quote));
        return won ? "stopped" : null;
      }
      case "remind": {
        const won = await claim(quote, "remind", (p, s) => ({
          ...p,
          dunning: { ...p.dunning, reminders: s.reminders },
        }));
        if (won) await notify.planReminder(won.quote, won.plan).then(mailed("reminder", quote));
        return won ? "reminded" : null;
      }
      case "firstPay": {
        const won = await claim(quote, "firstPay", (p, s) => ({
          ...p,
          dunning: startDunning(p, s.period),
        }));
        if (won)
          await notify.planFirstPay(won.quote, won.plan).then(mailed("first payment", quote));
        return won ? "firstPay" : null;
      }
      case "invoice": {
        const won = await claim(quote, "invoice", (p, s) => ({ ...p, invoicedPeriod: s.period }));
        if (won) await notify.planInvoice(won.quote, won.plan).then(mailed("invoice", quote));
        return won ? "invoiced" : null;
      }
      case "missed":
        return missed(quote, "missed", "unpaid");
      case "charge":
        return charge(quote, step);
      default:
        return null;
    }
  }

  return { plan, emailFailed: () => emailFailed };
}

/**
 * Runs every open plan once. Returns { checked, failed, emailFailed, more,
 * done: { <outcome>: count } }; more is true when the time budget ran out
 * first (the caller runs again).
 */
async function runBilling(deps) {
  const { repo, now, log = console.error, budgetMs = 30000, clock = () => Date.now() } = deps;
  const at = now();
  const runner = createRunner({ ...deps, log }, P.isoDay(at), at.toISOString());
  const started = clock();
  const out = { checked: 0, failed: 0, emailFailed: 0, more: false, done: {} };
  for (const quote of await repo.listOpenPlans()) {
    if (clock() - started > budgetMs) {
      out.more = true;
      break;
    }
    out.checked += 1;
    try {
      const outcome = await runner.plan(quote);
      if (outcome) out.done[outcome] = (out.done[outcome] || 0) + 1;
    } catch (err) {
      // One plan's failure must not stop the others; tomorrow tries again.
      out.failed += 1;
      log(`plan-billing: ${quote.quoteNumber}: ${err && (err.stack || err.message)}`);
    }
  }
  out.emailFailed = runner.emailFailed();
  return out;
}

module.exports = { runBilling };
