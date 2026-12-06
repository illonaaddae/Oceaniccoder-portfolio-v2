// The daily maintenance billing run: for each open plan, the one step
// maintenancePlan.billingStep picks for today, applied on the quote's etag.
// The write is the claim: an email goes out only after its write wins, so
// two runs at once (the cron and a manual dispatch) never send it twice.
// A card is charged with a fixed reference per period (mnt-<planId>-<n>),
// whose payment row is created before Paystack is called, so a period is
// charged once however many runs reach it. A row Paystack never received
// is marked "void" and charged again (same reference) on a later run. Settling is settleMaintenance.js,
// shared with the webhook and the plan page.
// Spec: docs/superpowers/specs/2026-12-05-maintenance-billing-design.md.

const P = require("./maintenancePlan");
const { settleMaintenancePayment, activate } = require("./settleMaintenance");

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_RECEIVED = "charge not received";
const NEVER_COMPLETED = "charge never completed";
const GIVE_UP_DAYS = 3;
const GIVE_UP_ATTEMPTS = 3;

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
    const { quote: after, changed } = await repo.updateWith(quote.id, (fresh) => {
      updated = null; // decide runs again after a lost race: only the last call counts
      const current = fresh.maintenancePlan;
      if (!current || current.id !== quote.maintenancePlan.id) return null;
      const step = P.billingStep(current, today);
      if (!step || step.type !== type) return null;
      updated = change(current, step);
      return { maintenancePlan: updated };
    });
    return changed && updated ? { quote: after, plan: updated } : null;
  }

  const startDunning = (p, period) => ({ period, since: today, reminders: 0 });

  async function missed(quote, type, reason) {
    const won = await claim(quote, type, (p, step) => ({
      ...p,
      status: p.periodsPaid > 0 ? "overdue" : p.status,
      dunning: startDunning(p, step.period),
      charging: null,
    }));
    if (won) await notify.planMissed(won.quote, won.plan, { reason }).then(mailed("missed", quote));
    return won ? "missed" : null;
  }

  // The charge for a cancelled plan is over without a payment: the plan
  // just ends on its cancel date.
  async function clearCharging(quote, plan) {
    await repo.updateWith(quote.id, (fresh) => {
      const p = fresh.maintenancePlan;
      return p && p.id === plan.id && p.charging
        ? { maintenancePlan: { ...p, charging: null } }
        : null;
    });
    return null;
  }

  // A period the owner marked as paid by hand (admin Mark paid). If the
  // payment row exists, the write that starts the plan failed: finish it.
  // If not, the row was never written: clear the mark so the plan is billed
  // again from the next run.
  async function finishManual(listed, period) {
    const plan = listed.maintenancePlan;
    const row = (await repo.listPayments(listed.quoteNumber)).find(
      (r) =>
        r.kind === "maintenance" &&
        r.manual &&
        r.status === "success" &&
        r.planRecordId === plan.id &&
        r.period === period,
    );
    if (row) {
      await activate({ repo, notify, payment: row, tx: null, quoteId: listed.id });
      return null;
    }
    await repo.updateWith(listed.id, (fresh) => {
      const p = fresh.maintenancePlan;
      return p && p.id === plan.id && p.manualPeriod === period && p.periodsPaid + 1 === period
        ? { maintenancePlan: { ...p, manualPeriod: null } }
        : null;
    });
    return null;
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

  // The charge request reached Paystack and was refused: a decline.
  const DECLINED = [400, 402, 422];
  // Paystack refused the request itself (key, permission, rate limit): no
  // charge was made, so the row is voided and the next run charges again.
  const NOT_SENT = [401, 403, 429];

  async function charge(listed, step) {
    // Mark the plan as charging this period, on its etag, before Paystack is
    // called. The client switching to invoices checks the mark in its own
    // etag write, so either the switch lands first (and the step here is no
    // longer "charge") or the switch is refused until the charge settles.
    let quote = null;
    let plan = null;
    let manual = false;
    await repo.updateWith(listed.id, (fresh) => {
      quote = null;
      plan = null;
      manual = false;
      const p = fresh.maintenancePlan;
      if (!p || p.id !== listed.maintenancePlan.id) return null;
      const current = P.billingStep(p, today);
      if (!current || current.type !== "charge" || current.period !== step.period) return null;
      // The owner is recording this period as paid outside Paystack.
      if (p.manualPeriod === step.period) {
        manual = true;
        return null;
      }
      quote = fresh;
      plan = p;
      return p.charging === step.period
        ? null
        : { maintenancePlan: { ...p, charging: step.period } };
    });
    if (manual) return finishManual(listed, step.period);
    if (!plan) return null;

    const reference = P.autoReference(plan.id, step.period);
    // Cancelled while this charge was out: keep settling it (a success keeps
    // the paid period), but never send it again or call a failure "missed".
    const cancelling = Boolean(plan.cancelAt);
    const notCharged = async (reason) =>
      cancelling ? clearCharging(quote, plan) : missed(quote, "charge", reason);
    let row = await repo.findPaymentByReference(reference);
    let send = false;
    if (!row && cancelling) return clearCharging(quote, plan);
    if (!row) {
      if (P.cardExpired(plan.card, today)) return missed(quote, "charge", "expired");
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
          attempts: 1,
          sentAt: nowIso,
        });
        send = true;
      } catch (err) {
        if (!err || err.code !== 409) throw err;
        row = await repo.findPaymentByReference(reference); // another run made it
      }
    } else if (row.status === "void") {
      // Paystack never had this reference, so it can be charged again, up to
      // 3 tries; the lock per try keeps two runs from both sending it.
      const attempts = row.attempts || 1;
      if (cancelling || attempts >= GIVE_UP_ATTEMPTS) {
        await repo.updatePayment(row.id, { status: "failed", note: NEVER_COMPLETED });
        return notCharged("declined");
      }
      if (P.cardExpired(plan.card, today)) return missed(quote, "charge", "expired");
      if (!(await deps.locks.take(`mcharge:${reference}:${attempts + 1}`))) return "pending";
      row = await repo.updatePayment(row.id, {
        status: "pending",
        note: null,
        attempts: attempts + 1,
        sentAt: nowIso,
      });
      send = true;
    }

    if (send) {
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
        const status = err && err.status;
        if (DECLINED.includes(status)) {
          await repo.updatePayment(row.id, {
            status: "failed",
            note: `charge: ${err.message}`.slice(0, 300),
          });
          return missed(quote, "charge", "declined");
        }
        if (NOT_SENT.includes(status)) {
          await repo.updatePayment(row.id, {
            status: "void",
            note: `not sent: ${err.message}`.slice(0, 300),
          });
          throw new Error(`charge ${reference} not sent (${status}): ${err.message}`);
        }
        // Unknown outcome (timeout, network, 5xx): the row stays pending and
        // the next run asks Paystack what happened.
        throw new Error(`charge ${reference} outcome unknown: ${err && err.message}`);
      }
    } else if (row.status === "failed") {
      return notCharged("declined");
    }

    const result = await settle(reference);
    if (result.state === "success" || result.state === "duplicate") return "charged";
    if (result.state === "failed") return notCharged("declined");
    // Still pending. A day on, a charge Paystack has no record of never
    // reached it: void it, and the next run charges again. One still not
    // final after 3 days is given up on: the client is asked to pay and the
    // owner is told (a late success then shows as a duplicate to refund).
    const age = Date.parse(nowIso) - Date.parse(row.sentAt || row.createdAt);
    if (age >= GIVE_UP_DAYS * DAY_MS) {
      await repo.updatePayment(row.id, { status: "failed", note: NEVER_COMPLETED });
      return notCharged("declined");
    }
    if (age >= DAY_MS) {
      try {
        await deps.verify(reference);
      } catch (err) {
        if (err && err.status === 404) {
          await repo.updatePayment(row.id, { status: "void", note: NOT_RECEIVED });
          return "pending";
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
