// /api/testimonial-request: asking someone for a testimonial, admin only.
//
//   GET   → { requests, sending }   newest first, each "sent" or "received"
//   POST  { name, email, note? } → { request }   emails them the Kind words link
//
// The link is /kind-words?r=<request id>. The form sends the id back with the
// testimonial (api/shared/submissions.js), and a request counts as received
// once a testimonial carries its id. The public form never touches the
// requests themselves: they live in the private `personal` database
// (shared/personal.js), read and written only here.
//
// Every send is an email from our domain on the shared Resend key, so it is
// capped: TESTIMONIAL_REQUEST_DAILY_CAP a UTC day across all instances
// (default 10, atomic, counted in the analytics container; the real limit),
// and one to the same address every 10 minutes. That last one is a claim
// record whose id comes from the address and the 10-minute window, so two
// requests racing for one address can't both create it. 10 an hour per
// instance is only a brake on a runaway client. TESTIMONIAL_REQUESTS=off
// stops sending (kill switch); the list still loads.

const { requireAdmin } = require("../shared/adminAuth");
const { send, readJson, handleError, HttpError } = require("../shared/http");
const crypto = require("crypto");
const { getDatabase, getAnalyticsContainer, newId } = require("../shared/cosmos");
const { getPersonalContainer, SCOPE } = require("../shared/personal");
const { createDailyCeiling } = require("../shared/dailyCeiling");
const { createRateLimiter } = require("../shared/rateLimit");
const { sendEmail } = require("../shared/email/send");
const { buildRequestEmail } = require("./email");

const CONTAINER = "testimonial_requests";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOUR_MS = 60 * 60 * 1000;
const REPEAT_MS = 10 * 60 * 1000;
const PER_HOUR = 10;
const DEFAULT_DAILY_CAP = 10;
const LIST_LIMIT = 100;

/** The day's cap from TESTIMONIAL_REQUEST_DAILY_CAP: a whole number 1–100, else the default. */
function dailyCap(env = process.env) {
  const n = Number(env.TESTIMONIAL_REQUEST_DAILY_CAP);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : DEFAULT_DAILY_CAP;
}

const sendingOn = (env = process.env) =>
  String(env.TESTIMONIAL_REQUESTS ?? "")
    .trim()
    .toLowerCase() !== "off";

function siteUrl(env = process.env) {
  return (env.SITE_URL || "https://oceaniccoder.dev").replace(/\/+$/, "");
}

/** The link in the email: the Kind words form, carrying the request id and their name. */
function requestLink(id, name, env = process.env) {
  return `${siteUrl(env)}/kind-words?${new URLSearchParams({ r: id, name })}`;
}

/** The claim id for one address in one 10-minute window. */
function claimId(email, nowMs) {
  const hash = crypto.createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 32);
  return `claim-${hash}-${Math.floor(nowMs / REPEAT_MS)}`;
}

/** The fields to store, or throws a 400 the dashboard can show. */
function validate(body) {
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!name) throw new HttpError(400, "Add their name.");
  if (name.length > 100) throw new HttpError(400, "The name is too long (100 characters at most).");
  if (!EMAIL.test(email) || email.length > 254)
    throw new HttpError(400, "That email address doesn't look right.");
  if (note.length > 1000)
    throw new HttpError(400, "The note is too long (1,000 characters at most).");
  return { name, email, ...(note ? { note } : {}) };
}

/** A stored request as the dashboard sees it. */
function view(doc, received) {
  const got = received.get(doc.id);
  const { scope, _rid, _self, _etag, _attachments, _ts, ...rest } = doc;
  return got
    ? { ...rest, status: "received", testimonialId: got.id, receivedAt: got.createdAt }
    : { ...rest, status: "sent" };
}

function createHandler(deps) {
  const allowHour = createRateLimiter({ limit: PER_HOUR, windowMs: HOUR_MS, maxKeys: 1 });

  async function list() {
    const docs = await deps.store.list(LIST_LIMIT);
    const received = docs.length ? await deps.received(docs.map((d) => d.id)) : new Map();
    return docs.map((d) => view(d, received));
  }

  async function removeQuietly(context, id, after) {
    try {
      await deps.store.remove(id);
    } catch (err) {
      context.log.error(
        `testimonial-request: couldn't remove ${id} after ${after}: ${err.message}`,
      );
    }
  }

  async function create(context, body) {
    if (!sendingOn(deps.env)) {
      throw new HttpError(503, "Testimonial requests are switched off for now.");
    }
    const fields = validate(body);
    const nowMs = deps.now().getTime();

    // Checked before the daily counter, so a double click doesn't use up the day.
    const recent = await deps.store.list(LIST_LIMIT);
    const repeat = recent.find(
      (d) =>
        d.email.toLowerCase() === fields.email.toLowerCase() &&
        nowMs - Date.parse(d.sentAt) < REPEAT_MS,
    );
    if (repeat) {
      throw new HttpError(
        409,
        `You asked ${repeat.name} a few minutes ago. Give it a little while.`,
      );
    }
    // The read above catches a repeat across a window boundary; the claim
    // catches two requests in flight at once.
    const claim = claimId(fields.email, nowMs);
    if (!(await deps.store.claim(claim))) {
      throw new HttpError(409, `You just asked ${fields.name}. Give it a little while.`);
    }
    // Nothing was sent past this point unless the email goes: a refusal or
    // failure lets the claim go, so asking again isn't met with a false 409.
    let doc;
    try {
      if (!allowHour("admin", 1, nowMs)) {
        throw new HttpError(429, "That's a lot of requests in an hour. Try again later.");
      }
      let room;
      try {
        room = await deps.reserveDaily(new Date(nowMs).toISOString().slice(0, 10), 1);
      } catch (err) {
        context.log.error(`testimonial-request: daily counter unavailable: ${err.message}`);
        throw new HttpError(
          503,
          "Couldn't check today's limit. Nothing was sent; try again shortly.",
        );
      }
      if (room < 1) {
        throw new HttpError(
          429,
          `You've sent today's ${dailyCap(deps.env)} requests. Try again tomorrow.`,
        );
      }

      doc = { id: newId(), scope: SCOPE, ...fields, sentAt: new Date(nowMs).toISOString() };
      await deps.store.create(doc);
    } catch (err) {
      await removeQuietly(context, claim, "a refused request");
      throw err;
    }
    const email = buildRequestEmail({
      ...fields,
      link: requestLink(doc.id, fields.name, deps.env),
    });
    let sent;
    try {
      sent = await deps.sendEmail({ to: fields.email, ...email });
    } catch (err) {
      sent = { ok: false, error: err.message };
    }
    if (!sent.ok) {
      context.log.error(`testimonial-request: email to request ${doc.id} failed: ${sent.error}`);
      // Both go, so asking again straight after works.
      for (const id of [doc.id, claim]) await removeQuietly(context, id, "a failed send");
      throw new HttpError(502, "Couldn't send the email. Nothing was sent; try again.");
    }
    return view(doc, new Map());
  }

  return async function (context, req) {
    const auth = await deps.requireAdmin(context, req);
    if (!auth || !auth.user)
      return send(context, (auth && auth.status) || 401, {
        error: (auth && auth.error) || "Sign in again.",
      });
    try {
      if (req.method === "GET") {
        return send(context, 200, { requests: await list(), sending: sendingOn(deps.env) });
      }
      const request = await create(context, readJson(req));
      return send(context, 200, { request });
    } catch (err) {
      return handleError(context, err, "testimonial-request");
    }
  };
}

/** The requests in the `personal` database. */
const cosmosStore = {
  async list(limit) {
    const c = await getPersonalContainer(CONTAINER);
    const { resources } = await c.items
      .query(
        {
          query:
            "SELECT * FROM c WHERE c.scope = @scope AND NOT IS_DEFINED(c.kind) ORDER BY c.sentAt DESC OFFSET 0 LIMIT @limit",
          parameters: [
            { name: "@scope", value: SCOPE },
            { name: "@limit", value: limit },
          ],
        },
        { partitionKey: SCOPE },
      )
      .fetchAll();
    return resources;
  },
  async create(doc) {
    await (await getPersonalContainer(CONTAINER)).items.create(doc);
  },
  /** Creates the claim record; false when it already exists. */
  async claim(id) {
    try {
      await (
        await getPersonalContainer(CONTAINER)
      ).items.create({ id, scope: SCOPE, kind: "claim" });
      return true;
    } catch (err) {
      if (err?.code === 409) return false;
      throw err;
    }
  },
  async remove(id) {
    await (await getPersonalContainer(CONTAINER)).item(id, SCOPE).delete();
  },
};

/** Request id → the testimonial that answered it ({ id, createdAt }). */
async function receivedFor(ids) {
  const { resources } = await getDatabase()
    .container("testimonials")
    .items.query({
      query:
        "SELECT c.id, c.requestId, c.createdAt FROM c WHERE IS_STRING(c.requestId) AND ARRAY_CONTAINS(@ids, c.requestId)",
      parameters: [{ name: "@ids", value: ids }],
    })
    .fetchAll();
  const byRequest = new Map();
  for (const t of resources) if (!byRequest.has(t.requestId)) byRequest.set(t.requestId, t);
  return byRequest;
}

let reserve;
module.exports = createHandler({
  requireAdmin,
  store: cosmosStore,
  received: receivedFor,
  reserveDaily: (day, count) =>
    (reserve ??= createDailyCeiling(getAnalyticsContainer(), {
      limit: dailyCap(),
      key: "testimonial-requests",
    }))(day, count),
  sendEmail,
  now: () => new Date(),
  env: process.env,
});
module.exports.createHandler = createHandler;
module.exports.requestLink = requestLink;
module.exports.dailyCap = dailyCap;
