// POST /api/quote-plan-billing — the daily maintenance billing run.
// Called once a day by .github/workflows/maintenance-offers.yml, after the
// offers, with CRON_SECRET in the x-cron-key header. Each open plan gets the
// step it is due today (shared/quotes/billingRun.js): the first-payment
// email, a card charge, an invoice, a reminder, a stop or its end. Answers
// { checked, failed, emailFailed, more, done }; more: true means the time
// budget ran out and the workflow calls again. MAINTENANCE_BILLING=off, or a
// value other than on/off, answers { paused: true } and touches nothing.

const { send, handleError } = require("../shared/http");
const { cronRefusal } = require("../shared/cronAuth");
const P = require("../shared/quotes/maintenancePlan");
const { createServices } = require("../shared/quotes/service");
const { runBilling } = require("../shared/quotes/billingRun");

function billingOn(env, log) {
  try {
    return P.billingEnabled(env, log);
  } catch {
    return false; // an invalid value is logged once by billingEnabled
  }
}

function createHandler(deps) {
  const env = deps.env || process.env;
  const run = deps.run || runBilling;
  return async function (context, req) {
    const refused = cronRefusal(req, deps.secret());
    if (refused) return send(context, refused[0], { error: refused[1] });
    try {
      const log = (m) => context.log.error(m);
      if (!billingOn(env, log)) return send(context, 200, { paused: true });
      const svc = deps.services();
      const result = await run({ ...svc, secretKey: env.PAYSTACK_SECRET_KEY || "", log });
      return send(context, 200, result);
    } catch (err) {
      return handleError(context, err, "quote-plan-billing");
    }
  };
}

module.exports = createHandler({
  services: createServices,
  secret: () => process.env.CRON_SECRET,
});
module.exports.createHandler = createHandler;
