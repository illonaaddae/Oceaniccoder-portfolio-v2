// Builds and sends each quote email. Never rejects: an email failure is
// logged by the caller from the returned { ok, error }. linkCode is the
// one-time "#k=" code for the client's own copy (see quote-admin actions);
// null leaves the links bare, so the page asks for an emailed code.
// mintReceiptCode(q, p) gives the receipt email's link code (receiptCodeMinter).

const T = require("../email/quoteEmails");
const M = require("./model");
const V = require("./views");
const { sendEmail } = require("../email/send");
const { receiptAccess } = require("../receipts/access");

/**
 * Mints the "#k=" code for a receipt email: the receipt binding at the
 * quote's current epoch. Never throws, since it runs inside settlement: gate
 * off, a missing secret or a failed epoch read give null (a bare link) and a
 * log line.
 */
function receiptCodeMinter({
  locks,
  env = process.env,
  nowMs = () => Date.now(),
  log = console.error,
}) {
  return async (q, p) => {
    const skip = (reason) => {
      log(`notify receipt link code skipped quote=${q.quoteNumber} reason=${reason}`);
      return null;
    };
    try {
      if (!locks) return skip("no lock store");
      if (!receiptAccess.gateEnabled(env, log)) return skip("gate off");
      const secret = receiptAccess.accessSecret(env, log);
      const record = { quote: q, payment: p };
      const epoch = await receiptAccess.currentEpoch(locks, record);
      return receiptAccess.mintLinkCode(secret, record, epoch, nowMs());
    } catch (err) {
      return skip(err.message);
    }
  };
}

function createNotifier({
  send = sendEmail,
  adminEmail = process.env.RESEND_TO_EMAIL,
  base = V.siteBase(),
  receiptSecret = process.env.RECEIPT_SIGNING_SECRET,
  mintReceiptCode = async () => null,
} = {}) {
  const safe = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      return { ok: false, error: err.message };
    }
  };
  // The plan page link every plan email carries; none without a secret.
  const planLink = (q) => (receiptSecret ? V.planUrl(q.id, receiptSecret, base) : null);
  const planView = (q, plan, extra = {}) =>
    V.planEmailView(q, plan, { base, planUrl: planLink(q), ...extra });
  const to = (address, mail) =>
    address
      ? send({ to: address, ...mail })
      : Promise.resolve({ ok: false, error: "no recipient" });

  // One email to the client and its alert to the owner.
  const both = async (q, plan, clientMail, ownerMail, extra = {}) => {
    const v = planView(q, plan, extra);
    const [client, admin] = await Promise.all([
      to(plan.clientEmail || q.clientEmail, clientMail(v)),
      to(adminEmail, ownerMail(v)),
    ]);
    return client.ok && admin.ok ? { ok: true } : { ok: false, error: client.error || admin.error };
  };

  return {
    quoteSent: (q, token, linkCode = null) =>
      safe(() => to(q.clientEmail, T.quoteSent(V.quoteSentView(q, token, base, linkCode)))),
    quoteAccepted: (q, token, stages) =>
      safe(() => to(q.clientEmail, T.quoteAccepted(V.acceptedView(q, token, stages, base)))),
    // A sent or accepted quote emailed again with a fresh link, to one address.
    // A sent quote gets the quote email. An accepted one gets what is due now:
    // the acceptance email while the deposit is due, else that stage's invoice.
    // codeByEmail: this copy has no link code but the gate is on.
    quoteEmailAgain: (q, token, stages, address, linkCode = null, codeByEmail = false) =>
      safe(() => {
        if (q.status !== "accepted")
          return to(address, T.quoteSent(V.quoteSentView(q, token, base, linkCode, codeByEmail)));
        // Only the earliest due stage: one email, one invoice. Once it is paid,
        // Email again sends the next stage if it has been requested; otherwise
        // Request (or Resend request) on that stage does.
        const due = M.paymentSummary(stages).nextDue;
        if (!due) return { ok: false, error: "nothing is due" };
        return to(
          address,
          due.index === 0
            ? T.quoteAccepted(V.acceptedView(q, token, stages, base, linkCode))
            : T.paymentRequest(V.requestView(q, due, token, stages, base, linkCode)),
        );
      }),
    decision: (q, decision) =>
      safe(() => to(adminEmail, T.quoteDecisionAlert(V.decisionView(q, decision, base)))),
    paymentRequest: (q, stage, token, stages, linkCode = null) =>
      safe(() =>
        to(q.clientEmail, T.paymentRequest(V.requestView(q, stage, token, stages, base, linkCode))),
      ),
    paymentReceived: (q, p, stages) =>
      safe(async () => {
        const linkCode = await mintReceiptCode(q, p).catch(() => null);
        const [client, admin] = await Promise.all([
          to(
            p.clientEmail || q.clientEmail,
            T.paymentReceipt(V.receiptEmailView(q, p, stages, base, receiptSecret, linkCode)),
          ),
          to(adminEmail, T.paymentAlert(V.alertView(q, p, stages, "paid", null, base))),
        ]);
        return client.ok && admin.ok
          ? { ok: true }
          : { ok: false, error: client.error || admin.error };
      }),
    maintenanceOffer: (q, stages) =>
      safe(() =>
        to(
          q.clientEmail,
          T.maintenanceOffer(V.maintenanceOfferEmailView(q, stages, { planUrl: planLink(q) })),
        ),
      ),
    planScheduled: (q, plan) =>
      safe(() => to(plan.clientEmail || q.clientEmail, T.planScheduled(planView(q, plan)))),
    planCancelled: (q, plan) =>
      safe(() => to(plan.clientEmail || q.clientEmail, T.planCancelled(planView(q, plan)))),
    planNew: (q, plan) => safe(() => to(adminEmail, T.planNewAlert(planView(q, plan)))),
    // The first (or any) period paid: a receipt to the client, an alert to the owner.
    planPaid: (q, plan, payment, { movedToInvoice = false } = {}) =>
      safe(async () => {
        const v = planView(q, plan, { payment, movedToInvoice });
        const [client, admin] = await Promise.all([
          to(plan.clientEmail || q.clientEmail, T.planReceipt(v)),
          to(adminEmail, T.planPaymentAlert(v)),
        ]);
        return client.ok && admin.ok
          ? { ok: true }
          : { ok: false, error: client.error || admin.error };
      }),
    // The daily billing run (billingRun.js).
    planFirstPay: (q, plan) =>
      safe(() => to(plan.clientEmail || q.clientEmail, T.planFirstPay(planView(q, plan)))),
    planInvoice: (q, plan) =>
      safe(() => to(plan.clientEmail || q.clientEmail, T.planInvoice(planView(q, plan)))),
    planReminder: (q, plan) =>
      safe(() => to(plan.clientEmail || q.clientEmail, T.planReminder(planView(q, plan)))),
    planMissed: (q, plan, { reason = "unpaid" } = {}) =>
      safe(() => both(q, plan, T.planMissed, T.planMissedAlert, { reason })),
    planStopped: (q, plan) => safe(() => both(q, plan, T.planStopped, T.planStoppedAlert)),
    paymentProblem: (q, p, problem) =>
      safe(() => to(adminEmail, T.paymentAlert(V.alertView(q, p, null, "problem", problem, base)))),
  };
}

module.exports = { createNotifier, receiptCodeMinter };
