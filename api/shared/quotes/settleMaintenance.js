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
  if (payment.status !== "pending") return { state: payment.status, payment };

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
    if (!quote || !plan || plan.id !== payment.planRecordId) {
      const { p } = await fail(quote ? "plan changed" : "quote not found");
      if (quote) await notify.paymentProblem(quote, p, "plan changed");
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

    const card = plan.method === "card" ? P.cardFromTransaction(tx) : null;
    const movedToInvoice = Boolean(card && !card.reusable);
    let activated = null;
    const { quote: after } = await repo.updateWith(quote.id, (fresh) => {
      const current = fresh.maintenancePlan;
      if (!current || current.id !== plan.id) return null;
      activated = {
        ...current,
        status: "active",
        periodsPaid: payment.period,
        paidThrough: P.periodEnd(current.startsOn, current.period, payment.period),
        startedAt: current.startedAt || p.paidAt,
        ...(card && card.reusable ? { card: card.card, cardAuth: card.auth } : {}),
        ...(movedToInvoice ? { method: "invoice", note: CARD_NOT_REUSABLE } : {}),
      };
      return { maintenancePlan: activated };
    });
    if (activated) await notify.planPaid(after, activated, p, { movedToInvoice });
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

module.exports = { settleMaintenancePayment, CARD_NOT_REUSABLE };
