// POST /api/finance: the owner's private finance ledger, behind the admin
// session. Nothing here is reachable from the public site or /api/data.

const { requireAdmin } = require("../shared/adminAuth");
const { send, readJson, handleError } = require("../shared/http");
const { createCosmosFinanceRepo } = require("../shared/finance/repo");
const { getDatabase } = require("../shared/cosmos");
const { createCosmosClientPaymentsSource } = require("../shared/finance/clientPayments");
const { briefConfig } = require("../shared/finance/brief");
const actions = require("./actions");

function createHandler(deps) {
  return async function (context, req) {
    const auth = await deps.requireAdmin(context, req);
    if (!auth || !auth.user)
      return send(context, (auth && auth.status) || 401, {
        error: (auth && auth.error) || "Sign in again.",
      });
    try {
      const { action, ...input } = readJson(req);
      const fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
      if (!fn) return send(context, 400, { error: `Unknown action: ${String(action)}` });
      const body = await fn(deps.repo(), input, deps.now(), { ...deps, log: context.log });
      return send(context, 200, body);
    } catch (err) {
      return handleError(context, err, "finance");
    }
  };
}

let repo;
let clientPayments;
module.exports = createHandler({
  requireAdmin,
  repo: () => (repo ??= createCosmosFinanceRepo()),
  now: () => new Date(),
  // Quotes, payments and invoices in the `portfolio` database, read only.
  clientPayments: () => (clientPayments ??= createCosmosClientPaymentsSource(getDatabase())),
  // The payday brief's settings, read on every call (../shared/finance/brief.js).
  briefConfig: () => briefConfig(),
  // The day's cedi rates (../shared/finance/rates.js) and the brief's OpenAI call.
  fetch: (...args) => fetch(...args),
  // Per instance: after a failed rate fetch, loads skip it for a while.
  rateCooldown: { until: 0 },
});
module.exports.createHandler = createHandler;
