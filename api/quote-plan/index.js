// /api/quote-plan — the client's maintenance plan page.
//   GET  ?id&s[&admin=1]                         -> { page }
//   POST { action: "choose", id, s, planId, period, method, email, consent } -> { plan, payable }
//   POST { action: "cancel", id, s }             -> { plan }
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
const { createServices } = require("../shared/quotes/service");

const VISIBLE = ["sent", "accepted", "declined", "expired"];
const ALREADY = "You already have a plan. Cancel it first to choose another.";
const PAUSED = "Plan sign-ups are paused right now. Please try again later.";
const NOTHING_TO_CANCEL = "There is no plan to cancel.";

const inactive = () => new HttpError(404, "This link is no longer active.", { inactive: true });

async function loadQuote(svc, id, sig, env) {
  if (typeof id !== "string" || !verifyPlan(id, sig, env.RECEIPT_SIGNING_SECRET)) throw inactive();
  const quote = await svc.repo.get(id);
  if (!quote || !VISIBLE.includes(quote.status)) throw inactive();
  return quote;
}

async function offerFor(svc, quote, now) {
  const payments = await svc.repo.listPayments(quote.quoteNumber);
  return M.maintenanceOffer(quote, M.stageStates(quote, payments, now.getTime()));
}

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

function pageView(quote, offer, now, billingOn) {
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
    payable: P.payable(plan, now),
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
  const { quote: after, changed } = await svc.repo.updateWith(quote.id, (fresh) => {
    if (P.chooseError(fresh, offer, choice)) return null;
    const past = fresh.pastMaintenancePlans || [];
    const ended = fresh.maintenancePlan;
    const archived = ended ? [...past, { ...ended, cardAuth: null }] : past;
    created = P.newPlan({ quote: fresh, offer, choice, now, seq: archived.length + 1 });
    return { maintenancePlan: created, pastMaintenancePlans: archived };
  });
  if (!changed) throw new HttpError(409, ALREADY);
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
    // Nothing paid: the plan ends now. Paid: it runs to the end of the period.
    updated =
      p.periodsPaid > 0
        ? { ...p, cancelAt: p.paidThrough }
        : { ...p, status: "cancelled", cancelledAt: now.toISOString() };
    return { maintenancePlan: updated };
  });
  if (!changed) throw new HttpError(409, NOTHING_TO_CANCEL);
  await svc.notify.planCancelled(after, updated).then(logFailure(context, "plan cancelled"));
  return { plan: P.publicPlan(updated) };
}

function createHandler(deps) {
  const env = deps.env || process.env;
  const checkAdmin = deps.requireAdmin || requireAdmin;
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
        await gate(context, req, svc, quote, query.admin);
        const now = svc.now();
        const offer = await offerFor(svc, quote, now);
        if (!offer)
          throw new HttpError(409, "Maintenance plans open once your project has launched.");
        let billingOn = true;
        try {
          billingOn = P.billingEnabled(env, (m) => context.log.error(m));
        } catch {
          billingOn = false; // a bad setting pauses billing; the page still loads
        }
        return send(context, 200, { page: pageView(quote, offer, now, billingOn) });
      }
      const body = await readJson(req);
      const quote = await loadQuote(svc, body.id, body.s, env);
      // Acting needs the client's own unlock: no admin bypass (flag null).
      await gate(context, req, svc, quote, null);
      if (body.action === "choose")
        return send(context, 200, await choose(context, svc, quote, body, env));
      if (body.action === "cancel") return send(context, 200, await cancel(context, svc, quote));
      throw new HttpError(400, "Unknown action.");
    } catch (err) {
      return handleError(context, err, "quote-plan");
    }
  };
}

module.exports = createHandler({ services: createServices });
module.exports.createHandler = createHandler;
