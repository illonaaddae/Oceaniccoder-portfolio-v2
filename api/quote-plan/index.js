// /api/quote-plan — the client's maintenance plan page.
//   GET  ?id&s[&admin=1]                         -> { page }
//   POST { action: "choose", id, s, planId, period, method, email, consent } -> { plan, payable }
//   POST { action: "cancel", id, s }             -> { plan }
//   POST { action: "method", id, s, method, consent? } -> { plan }
//   POST { action: "pay", id, s, email, channel?, network? } -> { accessCode, authorizationUrl, reference }
//   GET  ?id&s&reference                         -> { state }: paid | pending | failed | duplicate
// id is the quote id and s its plan link signature (shared/tokens signPlan),
// so every plan email can link here without rotating the quote's token. The
// page sits behind the quote access gate; ?admin=1 (dashboard preview) may
// view but never act. MAINTENANCE_BILLING=off pauses choosing and paying,
// never cancelling. Spec: docs/superpowers/specs/2026-12-05-maintenance-billing-design.md.

const { send, readJson, handleError, HttpError, str } = require("../shared/http");
const { requireAdmin } = require("../shared/adminAuth");
const { verifyPlan } = require("../shared/tokens");
const M = require("../shared/quotes/model");
const V = require("../shared/quotes/views");
const A = require("../shared/quotes/access");
const P = require("../shared/quotes/maintenancePlan");
const { createServices, handleMaintenanceCharge } = require("../shared/quotes/service");

const VISIBLE = ["sent", "accepted", "declined", "expired"];
const ALREADY = "You already have a plan. Cancel it first to choose another.";
const PAUSED = "Plan sign-ups are paused right now. Please try again later.";
const NOTHING_TO_CANCEL = "There is no plan to cancel.";
const NOTHING_TO_PAY = "This plan has nothing to pay right now.";
// Choosing emails the owner and the client: a cap per quote per UTC day keeps
// a choose/cancel loop from turning into an email flood.
const CHOICES_PER_DAY = 5;
const TOO_MANY =
  "This plan has been changed too many times today. Please try again tomorrow, or email hello@oceaniccoder.dev.";
const CHANNELS = { card: "card", momo: "mobile_money" };
const REUSE_MS = 15 * 60 * 1000;
const STATE = {
  success: "paid",
  pending: "pending",
  failed: "failed",
  duplicate: "duplicate",
  unknown: "pending",
};

const inactive = () => new HttpError(404, "This link is no longer active.", { inactive: true });

async function loadQuote(svc, id, sig, env) {
  if (typeof id !== "string" || !verifyPlan(id, sig, env.RECEIPT_SIGNING_SECRET)) throw inactive();
  const quote = await svc.repo.get(id);
  if (!quote || !VISIBLE.includes(quote.status)) throw inactive();
  return quote;
}

async function offerFor(svc, quote, now, payments = null) {
  const rows = payments || (await svc.repo.listPayments(quote.quoteNumber));
  return M.maintenanceOffer(quote, M.stageStates(quote, rows, now.getTime()));
}

const CHARGE_PENDING =
  "Your card payment for this period is still being processed. Please try again tomorrow.";

/** The daily run's card charge for the plan's next period is still pending. */
const chargePending = (plan, payments) =>
  Boolean(plan) &&
  payments.some(
    (p) =>
      p.kind === "maintenance" &&
      p.automatic &&
      p.planRecordId === plan.id &&
      p.period === plan.periodsPaid + 1 &&
      p.status === "pending",
  );

function consentTexts(plans, currency) {
  const out = {};
  for (const p of plans) {
    out[p.id] = {
      month: p.monthlyMinor ? P.consentText(p.monthlyMinor, currency, "month") : null,
      year: p.yearlyMinor ? P.consentText(p.yearlyMinor, currency, "year") : null,
    };
  }
  return out;
}

function pageView(quote, offer, now, billingOn, pending) {
  const plans = (V.maintenanceView(quote.extras && quote.extras.maintenance) || { plans: [] })
    .plans;
  const plan = quote.maintenancePlan || null;
  return {
    quoteNumber: quote.quoteNumber,
    title: quote.title,
    clientName: quote.clientName,
    clientEmail: quote.clientEmail || "",
    currency: quote.currency,
    plans,
    freeEndsAt: offer.freeEndsAt,
    startsOn:
      plan && P.OPEN_STATUSES.includes(plan.status) ? plan.startsOn : P.startDate(offer, now),
    plan: P.publicPlan(plan),
    payable: !pending && P.payable(plan, now),
    chargePending: pending,
    dueOn: plan && P.OPEN_STATUSES.includes(plan.status) ? P.dueOn(plan) : null,
    savedCard: P.hasSavedCard(plan),
    // The words of the box a client ticks to switch an open plan to card.
    switchConsent:
      plan && P.OPEN_STATUSES.includes(plan.status) && plan.method === "invoice"
        ? P.consentText(plan.amountMinor, plan.currency, plan.period)
        : null,
    stopsOn: plan && plan.dunning ? P.addDays(plan.dunning.since, P.STOP_DAY) : null,
    billing: billingOn ? "on" : "off",
    consentTexts: consentTexts(plans, quote.currency),
  };
}

const logFailure = (context, label) => (r) => {
  if (r && !r.ok) context.log.error(`quote-plan: ${label} email failed: ${r.error}`);
};

async function choose(context, svc, quote, body, env) {
  const now = svc.now();
  if (!P.billingEnabled(env, (m) => context.log.error(m))) throw new HttpError(503, PAUSED);
  const offer = await offerFor(svc, quote, now);
  const choice = {
    planId: str(body.planId, 64),
    period: str(body.period, 8),
    method: str(body.method, 8),
    email: str(body.email, 254),
    consent: body.consent,
  };
  const problem = P.chooseError(quote, offer, choice);
  if (problem) throw new HttpError(problem === ALREADY ? 409 : 400, problem);
  let created = null;
  let refused = ALREADY;
  const today = P.isoDay(now);
  const { quote: after, changed } = await svc.repo.updateWith(quote.id, (fresh) => {
    if (P.chooseError(fresh, offer, choice)) return null;
    const used = fresh.planChoices && fresh.planChoices.day === today ? fresh.planChoices.count : 0;
    if (used >= CHOICES_PER_DAY) {
      refused = TOO_MANY;
      return null;
    }
    // Only plans that were paid are kept: the payment records point at them.
    const past = fresh.pastMaintenancePlans || [];
    const ended = fresh.maintenancePlan;
    const archived =
      ended && ended.periodsPaid > 0 ? [...past, { ...ended, cardAuth: null }] : past;
    created = P.newPlan({ quote: fresh, offer, choice, now, seq: archived.length + 1 });
    return {
      maintenancePlan: created,
      pastMaintenancePlans: archived,
      planChoices: { day: today, count: used + 1 },
    };
  });
  if (!changed) throw new HttpError(refused === TOO_MANY ? 429 : 409, refused);
  const payable = P.payable(created, now);
  await Promise.all([
    svc.notify.planNew(after, created).then(logFailure(context, "new plan")),
    payable
      ? null
      : svc.notify.planScheduled(after, created).then(logFailure(context, "plan scheduled")),
  ]);
  return { plan: P.publicPlan(created), payable };
}

async function cancel(context, svc, quote) {
  const now = svc.now();
  const open = (p) => p && P.OPEN_STATUSES.includes(p.status) && !p.cancelAt;
  if (!open(quote.maintenancePlan)) throw new HttpError(409, NOTHING_TO_CANCEL);
  const planId = quote.maintenancePlan.id;
  let updated = null;
  const { quote: after, changed } = await svc.repo.updateWith(quote.id, (fresh) => {
    const p = fresh.maintenancePlan;
    if (!open(p) || p.id !== planId) return null;
    // A paid-up plan runs to the end of its period. Nothing paid, or a
    // missed period (overdue): it ends now.
    updated =
      p.status === "active" && p.periodsPaid > 0
        ? { ...p, cancelAt: p.paidThrough, cardAuth: null }
        : { ...p, status: "cancelled", cancelledAt: now.toISOString(), cardAuth: null };
    return { maintenancePlan: updated };
  });
  if (!changed) throw new HttpError(409, NOTHING_TO_CANCEL);
  await svc.notify.planCancelled(after, updated).then(logFailure(context, "plan cancelled"));
  return { plan: P.publicPlan(updated) };
}

const SAME_METHOD = "Your plan already uses that payment method.";
const NOTHING_TO_SWITCH = "There is no plan to change.";

// Card <-> invoice on an open plan. Switching to card records the consent
// again; switching to invoices forgets the saved card. Sends no email. While
// billing is paused only a switch to invoices works (like cancelling).
async function switchMethod(context, svc, quote, body, env) {
  const now = svc.now();
  const method = str(body.method, 8);
  if (method !== "card" && method !== "invoice")
    throw new HttpError(400, "Choose card or invoice.");
  if (method === "card" && !P.billingEnabled(env, (m) => context.log.error(m)))
    throw new HttpError(503, PAUSED);
  if (method === "card" && body.consent !== true)
    throw new HttpError(400, "Tick the box to agree to automatic charges.");
  const open = (p) => p && P.OPEN_STATUSES.includes(p.status) && !p.cancelAt;
  if (!open(quote.maintenancePlan)) throw new HttpError(409, NOTHING_TO_SWITCH);
  // A pending card charge may still go through: switching now could have
  // the client pay the same period twice.
  const payments = await svc.repo.listPayments(quote.quoteNumber);
  if (chargePending(quote.maintenancePlan, payments)) throw new HttpError(409, CHARGE_PENDING);
  const planId = quote.maintenancePlan.id;
  let updated = null;
  let refused = NOTHING_TO_SWITCH;
  const { changed } = await svc.repo.updateWith(quote.id, (fresh) => {
    updated = null; // decide runs again after a lost race
    refused = NOTHING_TO_SWITCH;
    const p = fresh.maintenancePlan;
    if (!open(p) || p.id !== planId) return null;
    if (p.charging === p.periodsPaid + 1) {
      refused = CHARGE_PENDING;
      return null;
    }
    if (p.method === method) {
      refused = SAME_METHOD;
      return null;
    }
    const at = now.toISOString();
    updated =
      method === "card"
        ? {
            ...p,
            method,
            methodChangedAt: at,
            consent: {
              text: P.consentText(p.amountMinor, p.currency, p.period),
              at,
              amountMinor: p.amountMinor,
            },
          }
        : { ...p, method, methodChangedAt: at, consent: null, card: null, cardAuth: null };
    return { maintenancePlan: updated };
  });
  if (!changed || !updated) throw new HttpError(409, refused);
  return { plan: P.publicPlan(updated) };
}

// The first period's checkout. A card plan always pays by card (that saves
// the card for renewals); an invoice plan pays by card once or Mobile Money.
async function pay(context, svc, quote, body, env) {
  const now = svc.now();
  if (!P.billingEnabled(env, (m) => context.log.error(m))) throw new HttpError(503, PAUSED);
  const plan = quote.maintenancePlan;
  if (!P.payable(plan, now)) throw new HttpError(409, NOTHING_TO_PAY);
  const email = str(body.email, 254).toLowerCase();
  if (!M.EMAIL_RE.test(email)) throw new HttpError(400, "Enter a valid email for your receipt.");
  // With no card saved yet, a card plan pays by card, which saves it. A
  // missed period on a saved card may be paid by card or Mobile Money.
  const channel = plan.method === "card" && !plan.cardAuth ? "card" : str(body.channel, 8);
  if (!CHANNELS[channel]) throw new HttpError(400, "Choose card or Mobile Money.");
  const network = channel === "momo" ? str(body.network, 20) : "";
  if (channel === "momo" && !Object.prototype.hasOwnProperty.call(M.MOMO_NETWORKS, network))
    throw new HttpError(400, "Choose your Mobile Money network.");
  const note = network ? `${M.NETWORK_NOTE}${network}` : undefined;
  const period = plan.periodsPaid + 1;

  // A second click, or two tabs: hand back the open checkout.
  const payments = await svc.repo.listPayments(quote.quoteNumber);
  if (chargePending(plan, payments)) throw new HttpError(409, CHARGE_PENDING);
  const reuse = payments.find(
    (p) =>
      p.kind === "maintenance" &&
      p.planRecordId === plan.id &&
      p.period === period &&
      p.status === "pending" &&
      p.method === channel &&
      (channel !== "momo" || p.note === note) &&
      p.clientEmail === email &&
      p.accessCode &&
      now.getTime() - Date.parse(p.createdAt) < REUSE_MS,
  );
  if (reuse) {
    return {
      accessCode: reuse.accessCode,
      authorizationUrl: `https://checkout.paystack.com/${reuse.accessCode}`,
      reference: reuse.paystackReference,
    };
  }

  const reference = P.paymentReference(quote.quoteNumber, plan.seq, period);
  const row = await svc.repo.createPayment({
    kind: "maintenance",
    quoteId: quote.id,
    quoteNumber: quote.quoteNumber,
    planRecordId: plan.id,
    period,
    invoiceNumber: P.periodInvoiceNumber(quote.quoteNumber, plan.seq, period),
    clientName: quote.clientName,
    clientEmail: email,
    amountMinor: plan.amountMinor,
    amount: plan.amountMinor / 100,
    currency: plan.currency,
    method: channel,
    status: "pending",
    paystackReference: reference,
    ...(note ? { note } : {}),
  });
  const base = V.siteBase();
  const page = `${base}${V.planPath(quote.id, env.RECEIPT_SIGNING_SECRET)}`;
  try {
    const init = await svc.initialize({
      email,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
      reference,
      channels: [CHANNELS[channel]],
      callbackUrl: `${page}&reference=${encodeURIComponent(reference)}`,
      metadata: {
        kind: "maintenance",
        quoteNumber: quote.quoteNumber,
        planRecordId: plan.id,
        period,
        momoNetwork: network || null,
        cancel_action: page,
      },
    });
    await svc.repo.updatePayment(row.id, { accessCode: init.accessCode });
    return { accessCode: init.accessCode, authorizationUrl: init.authorizationUrl, reference };
  } catch (err) {
    await svc.repo.updatePayment(row.id, {
      status: "failed",
      note: `initialize: ${err.message}`.slice(0, 300),
    });
    throw new HttpError(502, "Paystack couldn't start the payment. Please try again in a minute.");
  }
}

// The plan page's return check: the state of one of this quote's plan payments.
async function check(svc, quote, query, charge) {
  const reference = str(query.reference, 80);
  const payment = reference ? await svc.repo.findPaymentByReference(reference) : null;
  if (!payment || payment.quoteId !== quote.id || payment.kind !== "maintenance")
    throw new HttpError(404, "Payment not found.");
  const result = await charge(reference, svc);
  return { state: STATE[result.state] || "pending" };
}

function createHandler(deps) {
  const env = deps.env || process.env;
  const checkAdmin = deps.requireAdmin || requireAdmin;
  const charge = deps.handleMaintenanceCharge || handleMaintenanceCharge;
  const gate = (context, req, svc, quote, flag) =>
    A.requireAccess({
      env,
      logError: (message) => context.log.error(message),
      locks: svc.locks,
      req,
      quote,
      nowMs: svc.now().getTime(),
      isAdmin: A.adminCheck(checkAdmin, context, req, flag),
    });

  return async function (context, req) {
    try {
      const svc = deps.services();
      if (req.method === "GET") {
        const query = req.query || {};
        const quote = await loadQuote(svc, query.id, query.s, env);
        // Like quote-pay's check, the state of a payment needs only the signed
        // link and the reference, not the unlock.
        if (query.reference) return send(context, 200, await check(svc, quote, query, charge));
        await gate(context, req, svc, quote, query.admin);
        const now = svc.now();
        const payments = await svc.repo.listPayments(quote.quoteNumber);
        const offer = await offerFor(svc, quote, now, payments);
        if (!offer)
          throw new HttpError(409, "Maintenance plans open once your project has launched.");
        let billingOn = true;
        try {
          billingOn = P.billingEnabled(env, (m) => context.log.error(m));
        } catch {
          billingOn = false; // a bad setting pauses billing; the page still loads
        }
        return send(context, 200, {
          page: pageView(
            quote,
            offer,
            now,
            billingOn,
            chargePending(quote.maintenancePlan, payments),
          ),
        });
      }
      const body = await readJson(req);
      const quote = await loadQuote(svc, body.id, body.s, env);
      // Acting needs the client's own unlock: no admin bypass (flag null).
      await gate(context, req, svc, quote, null);
      if (body.action === "choose")
        return send(context, 200, await choose(context, svc, quote, body, env));
      if (body.action === "cancel") return send(context, 200, await cancel(context, svc, quote));
      if (body.action === "method")
        return send(context, 200, await switchMethod(context, svc, quote, body, env));
      if (body.action === "pay")
        return send(context, 200, await pay(context, svc, quote, body, env));
      throw new HttpError(400, "Unknown action.");
    } catch (err) {
      return handleError(context, err, "quote-plan");
    }
  };
}

module.exports = createHandler({ services: createServices });
module.exports.createHandler = createHandler;
