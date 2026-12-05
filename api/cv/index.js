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
const { createBlobCvStore } = require("../shared/cv/store");
const { autoPublish } = require("../shared/cv/publish");
const actions = require("./actions");

/** Actions that change what the PDF shows, and how its history names them. */
const AUTO_TRIGGERS = {
  saveProfile: "Edited your profile",
  saveEntry: "Edited an item",
  setShown: "Showed or hid an item",
  reorder: "Reordered a section",
  deleteEntry: "Deleted an item",
  approveDraft: "Approved CV text",
  importApply: "Imported your CV",
};

function createHandler(deps) {
  // Per instance: stops double clicks; the daily cap is the durable limit.
  const limiter = createRateLimiter({ limit: 3 });
  // The bulk "write CV text" run calls one project at a time.
  const textLimiter = createRateLimiter({ limit: 20 });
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
      const repo = deps.repo();
      const store = deps.store();
      const now = deps.now();
      const body = await fn(
        {
          repo,
          store,
          sites: deps.sites,
          render: deps.render,
          ai: deps.ai,
          drafter: deps.drafter(),
          importer: deps.importer(),
          projects: deps.projects,
          limiter,
          textLimiter,
          log: context.log,
        },
        input,
        now,
      );
      if (Object.prototype.hasOwnProperty.call(AUTO_TRIGGERS, action)) {
        // Never throws: the save above already happened.
        await autoPublish(
          { repo, sites: deps.sites, render: deps.render, store, log: context.log },
          { trigger: AUTO_TRIGGERS[action], now },
        );
      }
      return send(context, 200, body);
    } catch (err) {
      return handleError(context, err, "cv");
    }
  };
}

let repo;
let store;
let drafter;
let importer;
module.exports = createHandler({
  requireAdmin,
  repo: () => (repo ??= createCosmosCvRepo()),
  store: () => (store ??= createBlobCvStore()),
  sites: createSiteReader(),
  render: renderCv,
  ai: aiConfig(),
  drafter: () => (drafter ??= createDrafter({ config: aiConfig(), fetch })),
  importer: () => (importer ??= createImporter({ config: aiConfig(), fetch })),
  projects: createProjectReader(),
  now: () => new Date(),
});
module.exports.createHandler = createHandler;
module.exports.AUTO_TRIGGERS = AUTO_TRIGGERS;
