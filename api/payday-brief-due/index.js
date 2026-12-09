// POST /api/payday-brief-due — the payday brief's daily run. Called once a
// day by .github/workflows/maintenance-offers.yml with CRON_SECRET in the
// x-cron-key header. Writes this month's brief only on her payday, when the
// month has none yet (shared/finance/briefRun.js). Answers { written: id }
// or { skipped: "off" | "no plan" | "not payday" | "done" | "cap" }.

const { send, handleError } = require("../shared/http");
const { cronRefusal } = require("../shared/cronAuth");
const { createCosmosFinanceRepo } = require("../shared/finance/repo");
const { briefConfig } = require("../shared/finance/brief");
const { writePaydayBrief } = require("../shared/finance/briefRun");

function createHandler(deps) {
  return async function (context, req) {
    const refused = cronRefusal(req, deps.secret());
    if (refused) return send(context, refused[0], { error: refused[1] });
    try {
      const result = await writePaydayBrief(
        { repo: deps.repo(), config: deps.config(), fetch: deps.fetch, log: context.log },
        deps.now(),
      );
      return send(context, 200, result);
    } catch (err) {
      return handleError(context, err, "payday-brief-due");
    }
  };
}

let repo;
module.exports = createHandler({
  repo: () => (repo ??= createCosmosFinanceRepo()),
  config: () => briefConfig(),
  fetch: (...args) => fetch(...args),
  now: () => new Date(),
  secret: () => process.env.CRON_SECRET,
});
module.exports.createHandler = createHandler;
