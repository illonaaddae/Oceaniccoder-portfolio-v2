// POST /api/chat — the site's chat assistant, answered by CHAT_MODEL (default
// gpt-4o-mini, and only a model on ALLOWED_MODELS) under the owner's
// OPENAI_API_KEY. CHAT=off (any case) pauses it: 503 code "down" before any
// rate limit, Turnstile, Cosmos or OpenAI work. Answers are grounded: the
// system prompt (prompt.js) carries api/chat/knowledge.json, and the model
// returns JSON { answer, sources } where sources are page ids from that file;
// answer.js keeps only ids that exist (max 3) and returns them as page
// objects, so the model can't invent a link. Non-JSON output is returned as
// plain text with no sources. The OpenAI call times out after 20 s (504,
// code "timeout"). 429 bodies carry code "busy" (per minute) or "daily". Anonymous, so every accepted request costs money.
// Spend is capped four ways, in this order:
//   1. Origin: a browser request from any site other than oceaniccoder.dev
//      (or the deployment's own host) is refused, and CORS is never `*`, so
//      another site can't embed the bot for its visitors;
//   2. 10 requests a minute per client, per instance. The key is the IP the
//      platform appended (clientIp), with IPv6 grouped by /64 (rateLimitKey);
//   3. proof of a real visitor: the first message carries a Turnstile token,
//      and the reply hands back a signed chat token (30 minutes, bound to the
//      client's rate-limit key) that later messages carry instead;
//   4. CHAT_DAILY_LIMIT requests (default 500) per UTC day across all
//      instances, one atomic Cosmos counter patch per request
//      (shared/dailyCeiling.js). If the counter can't be reached the request
//      is refused: an unbounded bill is worse than a chat outage.
// A body with more than 50 messages is refused (400) before any of that work.
// The conversation sent on is cut to the last 12 messages, 1,000 characters
// each and 6,000 in total. A hard monthly budget on the OpenAI project is the
// backstop for everything here.
//
// Chat tokens are HMACs under CHAT_TOKEN_SECRET (falling back to
// QUOTE_ACCESS_SECRET, with a "chat" purpose prefix so neither signature can
// stand in for the other). Without either secret, or without
// TURNSTILE_SECRET_KEY, the endpoint answers 503.

const https = require("https");
const crypto = require("crypto");
const { clientIp, verifyTurnstile } = require("../shared/turnstile");
const { createRateLimiter, rateLimitKey } = require("../shared/rateLimit");
const { createDailyCeiling } = require("../shared/dailyCeiling");
const { getAnalyticsContainer } = require("../shared/cosmos");
const { signLink, verifyLink } = require("../shared/tokens");
const knowledge = require("./knowledge.json");
const { buildSystemPrompt, pageIds } = require("./prompt");
const { parseAnswer, fallbackAnswer } = require("./answer");

const SYSTEM_PROMPT = buildSystemPrompt(knowledge);
const PAGE_IDS = pageIds(knowledge);
const OPENAI_TIMEOUT_MS = 20_000;

const PER_CLIENT_LIMIT = 10;
const DEFAULT_MODEL = "gpt-4o-mini";
// CHAT_MODEL is read from settings, but only these models may be billed: a
// typo or a pricier model falls back to the default (logged once).
const ALLOWED_MODELS = new Set(["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1-nano"]);
const DEFAULT_DAILY_LIMIT = 500;
const CHAT_TOKEN_TTL_MS = 30 * 60 * 1000;
const MAX_MESSAGES = 12;
const MAX_BODY_MESSAGES = 50;
const MAX_MESSAGE_CHARS = 1000;
const MAX_TOTAL_CHARS = 6000;
const DEFAULT_ORIGINS = ["https://oceaniccoder.dev", "https://www.oceaniccoder.dev"];
const LOCAL_ORIGINS = ["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:3000"];

const BASE_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

/** Functions Core Tools sets Development; Azure leaves it unset or Production. */
const isLocal = (env) => env.AZURE_FUNCTIONS_ENVIRONMENT === "Development";

function allowedOrigins(env) {
  const extra = env.ALLOWED_ORIGIN ? [env.ALLOWED_ORIGIN] : [];
  return new Set([...DEFAULT_ORIGINS, ...extra, ...(isLocal(env) ? LOCAL_ORIGINS : [])]);
}

/**
 * Whether a request's Origin may use the bot. No Origin (curl, a server) is
 * left to the Turnstile and chat-token checks. An Origin on the allow-list,
 * or one naming the host the request was sent to (preview deployments), is
 * accepted; any other site is refused.
 */
function originAllowed(headers, env) {
  const origin = headers.origin;
  if (!origin) return true;
  if (allowedOrigins(env).has(origin)) return true;
  let host;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const own = [headers["x-forwarded-host"], headers.host]
    .filter(Boolean)
    .map((h) => String(h).split(",")[0].trim().toLowerCase());
  return own.includes(host);
}

function corsHeaders(headers, env) {
  const origin = headers.origin;
  if (!origin || !originAllowed(headers, env)) return { ...BASE_HEADERS, Vary: "Origin" };
  return {
    ...BASE_HEADERS,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function tokenSecret(env) {
  return env.CHAT_TOKEN_SECRET || env.QUOTE_ACCESS_SECRET || "";
}

/** A chat token: `<expiry ms>.<nonce>.<signature over both and the client key>`. */
function issueChatToken(clientKey, nowMs, secret) {
  const exp = nowMs + CHAT_TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString("base64url");
  return `${exp}.${nonce}.${signLink("chat", `${exp}.${nonce}.${clientKey}`, secret)}`;
}

function chatTokenValid(token, clientKey, nowMs, secret) {
  if (typeof token !== "string" || token.length > 200) return false;
  const [exp, nonce, sig, extra] = token.split(".");
  if (extra !== undefined || !/^\d{13}$/.test(exp || "") || !nonce) return false;
  if (Number(exp) <= nowMs) return false;
  return verifyLink("chat", `${exp}.${nonce}.${clientKey}`, sig, secret);
}

/**
 * The conversation as sent to OpenAI: the newest messages that fit in
 * MAX_MESSAGES and MAX_TOTAL_CHARS, each cut to MAX_MESSAGE_CHARS, with roles
 * limited to user and assistant so a client can't inject a system message.
 */
function trimConversation(messages) {
  const out = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0 && out.length < MAX_MESSAGES; i -= 1) {
    const m = messages[i];
    if (!m || typeof m !== "object") continue;
    const content = String(m.content ?? "").slice(0, MAX_MESSAGE_CHARS);
    if (!content) continue;
    if (total + content.length > MAX_TOTAL_CHARS) break;
    total += content.length;
    out.unshift({ role: m.role === "assistant" ? "assistant" : "user", content });
  }
  return out;
}

/** CHAT=off (any case, surrounding spaces ignored) pauses the assistant. */
function chatPaused(env) {
  return (
    String(env.CHAT ?? "")
      .trim()
      .toLowerCase() === "off"
  );
}

/** The model to bill: CHAT_MODEL when it is on ALLOWED_MODELS, else the default. */
function chatModel(env) {
  const wanted = String(env.CHAT_MODEL ?? "").trim();
  if (!wanted) return { model: DEFAULT_MODEL, rejected: null };
  if (ALLOWED_MODELS.has(wanted)) return { model: wanted, rejected: null };
  return { model: DEFAULT_MODEL, rejected: wanted };
}

function dailyLimit(env) {
  const n = Number(env.CHAT_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

function httpsPost(hostname, path, headers, body, timeoutMs, transport = https) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    let timer;
    let settled = false;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const req = transport.request(
      {
        hostname: hostname.split(":")[0],
        port: hostname.includes(":") ? Number(hostname.split(":")[1]) : undefined,
        path,
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(data) },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => settle(resolve, { status: res.statusCode, body: raw }));
        res.on("error", (err) => settle(reject, err));
        res.on("aborted", () =>
          settle(
            reject,
            Object.assign(new Error("OpenAI response aborted"), { code: "ECONNRESET" }),
          ),
        );
      },
    );
    req.on("error", (err) => settle(reject, err));
    if (timeoutMs) {
      // Wall clock for the whole exchange, so a trickling body can't outlast it.
      timer = setTimeout(() => {
        const err = Object.assign(new Error("OpenAI request timed out"), { code: "ETIMEDOUT" });
        settle(reject, err);
        req.destroy(err);
      }, timeoutMs);
    }
    req.write(data);
    req.end();
  });
}

async function askOpenAI(apiKey, messages, { model = DEFAULT_MODEL, schemaIds = PAGE_IDS } = {}) {
  return httpsPost(
    "api.openai.com",
    "/v1/chat/completions",
    {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    {
      model,
      max_tokens: 400,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "answer",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["answer", "sources"],
            properties: {
              answer: { type: "string" },
              sources: { type: "array", items: { type: "string", enum: schemaIds } },
            },
          },
        },
      },
    },
    OPENAI_TIMEOUT_MS,
  );
}

function createHandler(deps = {}) {
  const env = deps.env || process.env;
  const now = deps.now || (() => Date.now());
  const verify = deps.verifyTurnstile || verifyTurnstile;
  const callOpenAI = deps.callOpenAI || askOpenAI;
  const getContainer = deps.container || getAnalyticsContainer;
  const allowClient = createRateLimiter({ limit: PER_CLIENT_LIMIT });
  let ceiling;
  let ceilingLimit;
  let modelWarned = false;

  return async function (context, req) {
    const headers = req.headers || {};
    const cors = corsHeaders(headers, env);
    const reply = (status, body) => {
      context.res = { status, headers: cors, body: body === undefined ? "" : JSON.stringify(body) };
    };

    if (!originAllowed(headers, env)) return reply(403, { error: "Origin not allowed" });
    if (req.method === "OPTIONS") return reply(204);

    if (chatPaused(env)) {
      return reply(503, {
        error: "The assistant is paused. You can still reach Illona through Say hello.",
        code: "down",
      });
    }

    const nowMs = now();
    const ip = clientIp(req);
    const clientKey = rateLimitKey(ip);
    if (!allowClient(clientKey, 1, nowMs)) {
      return reply(429, { error: "Too many requests. Please wait a moment.", code: "busy" });
    }

    const apiKey = env.OPENAI_API_KEY;
    const secret = tokenSecret(env);
    if (!apiKey || !secret) return reply(503, { error: "Chatbot not configured" });

    const { messages, chatToken, turnstileToken } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return reply(400, { error: "messages required" });
    }
    if (messages.length > MAX_BODY_MESSAGES) return reply(400, { error: "Too many messages" });
    const conversation = trimConversation(messages);
    if (conversation.length === 0) return reply(400, { error: "messages required" });

    let issued;
    if (!chatTokenValid(chatToken, clientKey, nowMs, secret)) {
      if (!turnstileToken) {
        return reply(403, { error: "Please complete the spam check.", code: "verify" });
      }
      const check = await verify(turnstileToken, ip);
      if (!check.ok) {
        // A missing TURNSTILE_SECRET_KEY (500 from verifyTurnstile) is a setup gap.
        const status = check.status === 400 ? 403 : check.status === 500 ? 503 : check.status;
        return reply(status, { error: check.error, code: "verify" });
      }
      issued = issueChatToken(clientKey, nowMs, secret);
    }

    const limit = dailyLimit(env);
    try {
      if (!ceiling || ceilingLimit !== limit) {
        ceiling = createDailyCeiling(getContainer(), { limit, key: "chat" });
        ceilingLimit = limit;
      }
      // Read the clock again: the Turnstile check may have run past midnight.
      const day = new Date(now()).toISOString().slice(0, 10);
      if ((await ceiling(day, 1)) < 1) {
        return reply(429, {
          error:
            "The assistant has reached its limit for today. You can still reach Illona through Say hello.",
          code: "daily",
          ...(issued && { chatToken: issued }),
        });
      }
    } catch (err) {
      context.log.error("Chat budget unavailable:", err && (err.message || err));
      return reply(503, { error: "AI service unavailable" });
    }

    const { model, rejected } = chatModel(env);
    if (rejected && !modelWarned) {
      modelWarned = true;
      (context.log.warn || context.log)(
        `CHAT_MODEL "${rejected.slice(0, 60)}" is not allowed; using ${DEFAULT_MODEL}`,
      );
    }

    try {
      const result = await callOpenAI(apiKey, conversation, {
        model,
        schemaIds: PAGE_IDS,
      });

      if (result.status !== 200) {
        context.log.error("OpenAI API error:", result.body);
        return reply(502, { error: "AI service unavailable" });
      }

      const data = JSON.parse(result.body);
      // No content (a refusal, or an empty reply): point to Say hello.
      const content = data.choices?.[0]?.message?.content;
      const answer = content
        ? parseAnswer(content, knowledge.pages)
        : fallbackAnswer(knowledge.pages);
      return reply(200, { ...answer, ...(issued && { chatToken: issued }) });
    } catch (err) {
      if (err && err.code === "ETIMEDOUT") {
        return reply(504, {
          error: "The assistant took too long. Please try again.",
          code: "timeout",
          ...(issued && { chatToken: issued }),
        });
      }
      context.log.error("Chat error:", err);
      return reply(500, { error: "Internal error" });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.trimConversation = trimConversation;
module.exports.ALLOWED_MODELS = ALLOWED_MODELS;
module.exports.httpsPost = httpsPost;
