// POST /api/cv: the owner's CV store (profile and entries) and its PDF
// preview, behind the admin session. Nothing here is reachable from the
// public site or /api/data.

const { requireAdmin } = require("../shared/adminAuth");
const { send, readJson, handleError } = require("../shared/http");
const { createCosmosCvRepo, createSiteReader, createProjectReader } = require("../shared/cv/repo");
const { aiConfig, createDrafter } = require("../shared/cv/draft");
const { createImporter } = require("../shared/cv/importer");
const { createRateLimiter } = require("../shared/rateLimit");
const { renderCv } = require("../shared/cv/render");
const actions = require("./actions");

function createHandler(deps) {
  // Per instance: stops double clicks; the daily cap is the durable limit.
  const limiter = createRateLimiter({ limit: 3 });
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
      const body = await fn(
        {
          repo: deps.repo(),
          sites: deps.sites,
          render: deps.render,
          ai: deps.ai,
          drafter: deps.drafter(),
          importer: deps.importer(),
          projects: deps.projects,
          limiter,
          log: context.log,
        },
        input,
        deps.now(),
      );
      return send(context, 200, body);
    } catch (err) {
      return handleError(context, err, "cv");
    }
  };
}

let repo;
let drafter;
let importer;
module.exports = createHandler({
  requireAdmin,
  repo: () => (repo ??= createCosmosCvRepo()),
  sites: createSiteReader(),
  render: renderCv,
  ai: aiConfig(),
  drafter: () => (drafter ??= createDrafter({ config: aiConfig(), fetch })),
  importer: () => (importer ??= createImporter({ config: aiConfig(), fetch })),
  projects: createProjectReader(),
  now: () => new Date(),
});
module.exports.createHandler = createHandler;
