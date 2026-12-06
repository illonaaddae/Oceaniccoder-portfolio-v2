// Settles one maintenance plan payment reference: the webhook, the plan
// page's check and its polling can all arrive at once. Follows settle.js:
// the settle lock lets one caller record the payment, and a lock per plan
// period (mperiod:<planRecordId>:<n>) stops one period being paid twice
// under two references (two tabs). A verified success activates the plan
// and, for a card plan, keeps Paystack's reusable authorization on the
// server for PR 3's renewals.

const S = require("./settlement");
const M = require("./model");
const P = require("./maintenancePlan");

const CARD_NOT_REUSABLE = "Card can't be charged again";

/** Why this payment can't apply to the quote's current plan, or null. */
function planProblem(plan, payment) {
  if (!plan || plan.id !== payment.planRecordId) return "plan changed";
  if (!P.OPEN_STATUSES.includes(plan.status)) return "plan cancelled";
  return null;
}

/**
 * Applies a successful payment to its plan: active, paid through the end of
 * the period and, for a card plan, Paystack's reusable card kept server-side.
 * Idempotent on the plan's etag: a plan already paid for this period is left
 * alone and no second receipt goes out. Run after the payment row reads
 * success, and again on a retry when that first run failed, so a payment is
 * never left recorded with its plan not started.
 */
async function activate({ repo, notify, payment, tx, quoteId }) {
  let activated = null;
  let problem = null;
  let movedToInvoice = false;
  const { quote: after, changed } = await repo.updateWith(quoteId, (fresh) => {
    // decide runs again after a lost race: only the last call counts.
    activated = null;
    problem = null;
    movedToInvoice = false;
    const current = fresh.maintenancePlan;
    problem = planProblem(current, payment);
    if (problem || current.periodsPaid >= payment.period) return null;
    const card = current.method === "card" ? P.cardFromTransaction(tx) : null;
    // A card that can't be reused moves the plan to invoices only when no
    // card is saved yet; a missed period paid by MoMo or another card keeps
    // the saved card, which is tried again next period.
    movedToInvoice = Boolean(card && card.card && !card.reusable && !current.cardAuth);
    activated = {
      ...current,
      status: "active",
      periodsPaid: payment.period,
      paidThrough: P.periodEnd(current.startsOn, current.period, payment.period),
      startedAt: current.startedAt || payment.paidAt,
      dunning: null,
      charging: null,
      // Cancelled while this period's charge was pending: the paid period is
      // kept, and the plan ends when it does.
      ...(current.cancelAt
        ? { cancelAt: P.periodEnd(current.startsOn, current.period, payment.period) }
        : {}),
      ...(card && card.reusable ? { card: card.card, cardAuth: card.auth } : {}),
      ...(movedToInvoice ? { method: "invoice", note: CARD_NOT_REUSABLE } : {}),
    };
    return { maintenancePlan: activated };
  });
  if (changed && activated) await notify.planPaid(after, activated, payment, { movedToInvoice });
  // Cancelled or replaced between the payment and this write: the money is in, the plan isn't.
  else if (problem) await notify.paymentProblem(after, payment, problem);
}

async function settleMaintenancePayment({
  repo,
  locks,
  verify,
  notify,
  reference,
  now = () => new Date().toISOString(),
  secretKey = process.env.PAYSTACK_SECRET_KEY || "",
}) {
  const payment = await repo.findPaymentByReference(reference);
  if (!payment || payment.kind !== "maintenance") return { state: "unknown" };
  if (payment.status === "success") {
    // Recorded earlier; finish starting the plan if that write failed then.
    const quote = await repo.get(payment.quoteId);
    const plan = quote && quote.maintenancePlan;
    if (plan && !planProblem(plan, payment) && plan.periodsPaid < payment.period) {
      const tx = await verify(reference);
      await activate({ repo, notify, payment, tx, quoteId: quote.id });
    }
    return { state: "success", payment };
  }
  // An automatic charge the run gave up on, without Paystack's verdict
  // (never completed, never received), is asked about again: a late success
  // is recorded, or shown as a duplicate to refund.
  const unresolved = payment.status === "failed" && payment.automatic && !payment.paystackId;
  if (payment.status !== "pending" && !unresolved) return { state: payment.status, payment };

  let tx;
  try {
    tx = await verify(reference);
  } catch (err) {
    if (err.status === 400 || err.status === 404) return { state: "pending", payment };
    throw err;
  }

  const mapped = S.mapPaystackStatus(tx.status);
  if (mapped === "pending") return { state: "pending", payment };

  const settleKey = `settle:${reference}`;
  if (!(await locks.take(settleKey))) {
    const current = await repo.findPaymentByReference(reference);
    return { state: current.status, payment: current };
  }

  let periodKey = null;
  try {
    const gateway = {
      channel: tx.channel || "",
      method: S.methodFromChannel(tx.channel),
      paystackId: String(tx.id || ""),
    };
    const fail = async (note, problem) => {
      const p = await repo.updatePayment(payment.id, { ...gateway, status: "failed", note });
      return { p, problem };
    };

    const quote = await repo.get(payment.quoteId);
    const plan = quote && quote.maintenancePlan;
    if (mapped === "failed") {
      const { p } = await fail(
        `${M.PAYSTACK_FAILURE_NOTE}${tx.gateway_response || tx.status}`.slice(0, 300),
      );
      return { state: "failed", payment: p };
    }
    const problem = quote ? planProblem(plan, payment) : "quote not found";
    if (problem) {
      const { p } = await fail(problem);
      if (quote) await notify.paymentProblem(quote, p, problem);
      return { state: "failed", payment: p };
    }
    if (tx.domain && tx.domain !== S.keyMode(secretKey)) {
      const { p } = await fail("mode-mismatch");
      await notify.paymentProblem(quote, p, "mode-mismatch");
      return { state: "failed", payment: p };
    }
    const check = S.checkSettlement({
      expectedMinor: payment.amountMinor,
      expectedCurrency: plan.currency,
      paidMinor: tx.amount,
      paidCurrency: tx.currency,
    });
    if (!check.ok) {
      const { p } = await fail(check.reason);
      await notify.paymentProblem(quote, p, check.reason);
      return { state: "failed", payment: p };
    }

    periodKey = `mperiod:${plan.id}:${payment.period}`;
    if (plan.periodsPaid >= payment.period || !(await locks.take(periodKey))) {
      periodKey = null; // held by the payment that settled this period
      const p = await repo.updatePayment(payment.id, {
        ...gateway,
        status: "duplicate",
        note: "period already paid",
      });
      await notify.paymentProblem(quote, p, "duplicate");
      return { state: "duplicate", payment: p };
    }

    const p = await repo.updatePayment(payment.id, {
      ...gateway,
      status: "success",
      paidAt: tx.paid_at || now(),
    });

    await activate({ repo, notify, payment: p, tx, quoteId: quote.id });
    return { state: "success", payment: p };
  } catch (err) {
    // As settle.js: release the period lock only while the payment is
    // provably still pending; stranding a period beats recording it twice.
    if (periodKey) {
      try {
        const fresh = await repo.findPaymentByReference(reference);
        if (fresh && fresh.status === "pending") await locks.release(periodKey);
      } catch {
        // keep the period lock
      }
    }
    try {
      await locks.release(settleKey);
    } catch {
      // the original error matters more
    }
    throw err;
  }
}

module.exports = { settleMaintenancePayment, activate, CARD_NOT_REUSABLE };
