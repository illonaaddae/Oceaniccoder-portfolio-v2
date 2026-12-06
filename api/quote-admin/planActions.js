// The admin Maintenance tab's actions on client maintenance plans, behind
// the admin session (quote-admin). The card authorization never leaves the
// server: plans go out through adminPlan. Spec:
// docs/superpowers/specs/2026-12-05-maintenance-billing-design.md.

const { HttpError, str } = require("../shared/http");
const P = require("../shared/quotes/maintenancePlan");
const { activate } = require("../shared/quotes/settleMaintenance");

const MANUAL_METHODS = ["bank", "momo", "cash"];
const OPEN_ORDER = { overdue: 0, scheduled: 1, active: 2 };
const NOT_FOUND = "That plan doesn't exist.";
const NOTHING_TO_CANCEL = "This plan is already cancelled or ended.";
const NOTHING_DUE = "Nothing is due on this plan right now.";
const ALREADY_PAID = "This period is already paid.";
const CHARGING = "The card is being charged for this period. Try again tomorrow.";
const STARTED_NOT =
  "The payment was recorded, but this plan was cancelled or replaced, so it didn't start. Check the plan and refund if needed.";

/** The plan as the owner sees it: the client's email, never the card authorization. */
function adminPlan(plan) {
  return { ...P.publicPlan(plan), clientEmail: plan.clientEmail || null };
}

const isOpen = (p) => Boolean(p) && P.OPEN_STATUSES.includes(p.status);

function row(quote, plan, current) {
  const open = current && isOpen(plan);
  return {
    quoteId: quote.id,
    quoteNumber: quote.quoteNumber,
    title: quote.title,
    clientName: quote.clientName,
    current,
    nextOn: open && !plan.cancelAt ? P.dueOn(plan) : null,
    stopsOn: open && plan.dunning ? P.addDays(plan.dunning.since, P.STOP_DAY) : null,
    plan: adminPlan(plan),
  };
}

// Overdue first, then scheduled and active by their next date; ended plans last.
function rank(a, b) {
  const order = (r) => (r.current && r.plan.status in OPEN_ORDER ? OPEN_ORDER[r.plan.status] : 9);
  if (order(a) !== order(b)) return order(a) - order(b);
  return String(a.nextOn || "~").localeCompare(String(b.nextOn || "~"));
}

/** The quote and the plan record (current or past) the input names. */
async function loadPlan(svc, input) {
  const quote = typeof input.quoteId === "string" ? await svc.repo.get(input.quoteId) : null;
  const id = str(input.planRecordId, 80);
  if (!quote || !id) throw new HttpError(404, NOT_FOUND);
  const current = quote.maintenancePlan && quote.maintenancePlan.id === id;
  const plan = current
    ? quote.maintenancePlan
    : (quote.pastMaintenancePlans || []).find((p) => p && p.id === id);
  if (!plan) throw new HttpError(404, NOT_FOUND);
  return { quote, plan, current };
}

async function detail(svc, quote, plan, current) {
  const payments = (await svc.repo.listPayments(quote.quoteNumber)).filter(
    (p) => p.kind === "maintenance" && p.planRecordId === plan.id && p.status !== "void",
  );
  return {
    row: row(quote, plan, current),
    payments,
    events: P.planEvents(plan, payments),
  };
}

const planActions = {
  async listPlans(svc) {
    const rows = [];
    for (const quote of await svc.repo.listPlanQuotes()) {
      if (quote.maintenancePlan) rows.push(row(quote, quote.maintenancePlan, true));
      for (const past of quote.pastMaintenancePlans || [])
        if (past) rows.push(row(quote, past, false));
    }
    return { billing: P.billingState(svc.env || process.env), rows: rows.sort(rank) };
  },

  async planDetail(svc, input) {
    const { quote, plan, current } = await loadPlan(svc, input);
    return detail(svc, quote, plan, current);
  },

  // The client's own cancel rules (P.cancelledPlan), and the same email.
  async planCancel(svc, input) {
    const { quote, plan, current } = await loadPlan(svc, input);
    const cancellable = (p) => current && isOpen(p) && !p.cancelAt;
    if (!cancellable(plan)) throw new HttpError(409, NOTHING_TO_CANCEL);
    let updated = null;
    const { quote: after, changed } = await svc.repo.updateWith(quote.id, (fresh) => {
      updated = null;
      const p = fresh.maintenancePlan;
      if (!p || p.id !== plan.id || !cancellable(p)) return null;
      updated = P.cancelledPlan(p, svc.now().toISOString());
      return { maintenancePlan: updated };
    });
    if (!changed || !updated) throw new HttpError(409, NOTHING_TO_CANCEL);
    const mail = await svc.notify.planCancelled(after, updated);
    return { ...(await detail(svc, after, updated, true)), emailed: Boolean(mail && mail.ok) };
  },

  // Emails the client the way to pay what is due now: the reminder for a
  // missed period, the first-payment email, or the invoice for a renewal.
  async planSendLink(svc, input) {
    const { quote, plan, current } = await loadPlan(svc, input);
    if (!current || !P.payable(plan, svc.now())) throw new HttpError(409, NOTHING_DUE);
    const send = plan.dunning
      ? svc.notify.planReminder
      : plan.periodsPaid === 0
        ? svc.notify.planFirstPay
        : svc.notify.planInvoice;
    const mail = await send(quote, plan);
    if (!mail || !mail.ok) throw new HttpError(502, "The email didn't send. Try again later.");
    return { ...(await detail(svc, quote, plan, current)), emailed: true };
  },

  // A payment made outside Paystack (bank transfer, MoMo to the owner, cash)
  // for the plan's next period. The period lock (mperiod:) is the one the
  // Paystack settlement takes, so the same period can't also be paid there.
  // Before the row is written the plan is marked (manualPeriod, on its etag):
  // a card charge the daily run started first refuses this, and the run
  // won't start one for a marked period.
  async planMarkPaid(svc, input, { admin } = {}) {
    if (!MANUAL_METHODS.includes(input.method))
      throw new HttpError(400, "Method must be bank, momo or cash.");
    const reference = str(input.reference, 80);
    if (!reference) throw new HttpError(400, "Enter the transfer reference.");
    const { quote, plan, current } = await loadPlan(svc, input);
    if (!current || !isOpen(plan) || plan.cancelAt) throw new HttpError(409, NOTHING_DUE);
    const period = plan.periodsPaid + 1;
    if (plan.charging === period) throw new HttpError(409, CHARGING);
    const paymentRef = P.paymentReference(quote.quoteNumber, plan.seq, period);
    const periodKey = `mperiod:${plan.id}:${period}`;

    if (!(await svc.locks.take(periodKey))) {
      // Recorded by hand earlier, but the write that starts the plan failed:
      // this retry finishes it. Anything else already paid the period.
      const earlier = (await svc.repo.listPayments(quote.quoteNumber)).find(
        (r) =>
          r.kind === "maintenance" &&
          r.manual &&
          r.status === "success" &&
          r.planRecordId === plan.id &&
          r.period === period,
      );
      if (earlier) return started(svc, quote.id, plan.id, earlier);
      throw new HttpError(409, ALREADY_PAID);
    }

    let payment;
    try {
      let refusal = null;
      const { changed } = await svc.repo.updateWith(quote.id, (fresh) => {
        refusal = null;
        const p = fresh.maintenancePlan;
        if (!p || p.id !== plan.id || !isOpen(p) || p.cancelAt || p.periodsPaid + 1 !== period)
          refusal = NOTHING_DUE;
        else if (p.charging === period) refusal = CHARGING;
        return refusal ? null : { maintenancePlan: { ...p, manualPeriod: period } };
      });
      if (refusal || !changed) throw new HttpError(409, refusal || NOTHING_DUE);
      payment = await svc.repo.createPayment({
        kind: "maintenance",
        manual: true,
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber,
        planRecordId: plan.id,
        period,
        invoiceNumber: P.periodInvoiceNumber(quote.quoteNumber, plan.seq, period),
        clientName: quote.clientName,
        clientEmail: plan.clientEmail || quote.clientEmail,
        amountMinor: plan.amountMinor,
        amount: plan.amountMinor / 100,
        currency: plan.currency,
        method: input.method,
        status: "success",
        paystackReference: paymentRef,
        bankReference: reference,
        paidAt: svc.now().toISOString(),
        note: str(input.note, 300) || null,
        recordedBy: (admin && (admin.email || admin.userDetails || admin.name)) || "admin",
      });
    } catch (err) {
      // No row was written: the period is still unpaid, so take the mark off
      // (or the daily run would skip it) and free the period.
      await svc.repo
        .updateWith(quote.id, (fresh) => {
          const p = fresh.maintenancePlan;
          return p && p.id === plan.id && p.manualPeriod === period && p.periodsPaid + 1 === period
            ? { maintenancePlan: { ...p, manualPeriod: null } }
            : null;
        })
        .catch(() => {});
      await svc.locks.release(periodKey).catch(() => {});
      throw err;
    }
    return started(svc, quote.id, plan.id, payment);
  },
};

// Starts the period a manual payment paid for and sends the receipt. If that
// write throws, the row stays and a retry of planMarkPaid finishes it.
async function started(svc, quoteId, planId, payment) {
  await activate({ repo: svc.repo, notify: svc.notify, payment, tx: null, quoteId });
  const after = await svc.repo.get(quoteId);
  const p = after && after.maintenancePlan;
  if (!p || p.id !== planId || p.periodsPaid < payment.period)
    // activate told the owner (paymentProblem); the money is in, the plan isn't.
    throw new HttpError(409, STARTED_NOT);
  return detail(svc, after, p, true);
}

module.exports = { planActions, adminPlan };
