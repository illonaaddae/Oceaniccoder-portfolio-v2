/* global module, require, process, setTimeout, clearTimeout, AbortController */
// Asks an OpenAI-compatible chat completions API (Gemini by default) for a
// project's CV role line and bullets, and checks the answer before anything
// is stored. Only /api/cv's `draft` action uses this, behind the admin role.
//
// The prompt carries project text that is already public on the site, or the
// owner's own notes for a CV-only project. Contact details never go in: the
// facts are picked by name, and the names below are refused outright.

const { HttpError } = require("../http");

const DEFAULTS = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
  model: "gemini-3.8-flash",
  // The lowest that model takes; Gemini 3 and later can't turn thinking off.
  reasoningEffort: "low",
  cap: 30,
};

// Thinking tokens count toward this on Gemini, so it leaves room for them.
const MAX_TOKENS = 4000;
const TIMEOUT_MS = 25_000;
const FACTS_MAX = 12_000;
const BULLET_MAX = 200;
const ROLE_LINE_MAX = 160;
const WARNING_MAX = 200;
const MAX_WARNINGS = 5;
const PRIVATE_FACTS = new Set(["email", "phone", "lines", "links", "address"]);

class DraftRejected extends Error {}

/**
 * Unset: the default. Empty, "off" or "none": not sent, for models that
 * refuse it (gpt-4o-mini). Azure drops empty settings, so "off" is the way
 * to turn it off there.
 */
function reasoningEffort(value) {
  if (value === undefined) return DEFAULTS.reasoningEffort;
  const v = value.trim();
  return v === "" || /^(off|none)$/i.test(v) ? null : v;
}

/** The AI service's name for the owner, from its address (the import's privacy note). */
function serviceName(baseUrl) {
  let host;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return "the AI service";
  }
  if (host === "generativelanguage.googleapis.com") return "Google Gemini";
  if (host === "api.openai.com") return "OpenAI";
  return host;
}

/** The AI settings from the environment; `enabled` is false without a key. */
function aiConfig(env = process.env) {
  const cap = Number(env.CV_DRAFT_DAILY_CAP);
  const base = env.CV_AI_BASE_URL || DEFAULTS.baseUrl;
  return {
    enabled: Boolean(env.CV_AI_API_KEY),
    apiKey: env.CV_AI_API_KEY || "",
    baseUrl: base.endsWith("/") ? base : `${base}/`,
    model: env.CV_AI_MODEL || DEFAULTS.model,
    reasoningEffort: reasoningEffort(env.CV_AI_REASONING_EFFORT),
    cap: Number.isInteger(cap) && cap > 0 ? cap : DEFAULTS.cap,
    service: serviceName(base),
  };
}

const SYSTEM = [
  "You write one project entry for a software engineer's CV.",
  "Reply with one JSON object and nothing else, shaped like",
  '{"roleLine": "...", "bullets": ["..."], "warnings": ["..."]}.',
  "Rules:",
  '- roleLine follows the pattern "Context | Type | Role", like the examples.',
  "- 3 to 5 bullets, one claim each, past-tense action verbs (present tense for current work).",
  `- At most ${BULLET_MAX} characters per bullet.`,
  "- Use only the facts given. Never invent numbers, metrics, team sizes, clients or dates.",
  "- No em dashes or en dashes.",
  '- When technologies are given, the last bullet may be "Tech stack: ..." listing them.',
  "- In warnings, list any claim you could not ground in the facts and any fact you needed but",
  "  did not have. Use an empty list when there are none.",
].join("\n");

function factsText(facts) {
  const kept = Object.fromEntries(
    Object.entries(facts).filter(([key, value]) => !PRIVATE_FACTS.has(key) && value != null),
  );
  const text = JSON.stringify(kept, null, 1);
  return text.length > FACTS_MAX ? `${text.slice(0, FACTS_MAX)}…` : text;
}

/** The chat messages for one draft: the rules, up to two approved examples, the facts. */
function buildMessages({ subject, examples = [] }) {
  const shown = examples
    .slice(0, 2)
    .map((e) => JSON.stringify({ roleLine: e.roleLine, bullets: e.bullets }));
  const messages = [{ role: "system", content: SYSTEM }];
  if (shown.length)
    messages.push({
      role: "user",
      content: `Approved entries from the same CV, for style only:\n${shown.join("\n")}`,
    });
  messages.push({
    role: "user",
    content: `Write the JSON entry for "${subject.title}". ${
      subject.kind === "notes" ? "The owner's notes" : "The project's details"
    }:\n${factsText(subject.facts)}`,
  });
  return messages;
}

const tidy = (s) => s.replace(/\s*[—–]\s*/g, ", ").trim();

function text(value, label, max) {
  if (typeof value !== "string") throw new DraftRejected(`${label} is not text`);
  const out = tidy(value);
  if (!out) throw new DraftRejected(`${label} is empty`);
  if (out.length > max) throw new DraftRejected(`${label} is too long`);
  return out;
}

/** The draft in a model's answer, or DraftRejected. A ```json fence is allowed. */
function parseDraft(answer) {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(answer.trim());
  let data;
  try {
    data = JSON.parse(fenced ? fenced[1] : answer.trim());
  } catch {
    throw new DraftRejected("not JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new DraftRejected("not an object");
  if (!Array.isArray(data.bullets) || data.bullets.length < 3 || data.bullets.length > 5)
    throw new DraftRejected("needs 3 to 5 bullets");
  const warnings = Array.isArray(data.warnings) ? data.warnings : [];
  return {
    roleLine: text(data.roleLine, "Role line", ROLE_LINE_MAX),
    bullets: data.bullets.map((b, i) => text(b, `Bullet ${i + 1}`, BULLET_MAX)),
    warnings: warnings
      .filter((w) => typeof w === "string" && w.trim())
      .slice(0, MAX_WARNINGS)
      .map((w) => tidy(w).slice(0, WARNING_MAX)),
  };
}

const UNUSABLE = "The AI's answer couldn't be used. Try again.";

/**
 * One chat completions request: `{ content, usage }`, or an HttpError the
 * admin can act on. The deadline covers sending, waiting and reading the
 * answer. An answer that isn't JSON comes back as empty content.
 */
async function requestCompletion({ config, fetch, messages, maxTokens, deadlineMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  const late = () => new HttpError(503, "The AI didn't answer in time. Try again.");
  try {
    let res;
    try {
      res = await fetch(`${config.baseUrl}chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.model,
          messages,
          max_tokens: maxTokens,
          ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
        }),
        signal: controller.signal,
      });
    } catch {
      throw late();
    }
    if (res.status === 429)
      throw new HttpError(
        503,
        "The AI is busy or out of free requests for today. Try again later.",
      );
    if (res.status === 401 || res.status === 403)
      throw new HttpError(502, "The AI refused the key. Check CV_AI_API_KEY.");
    if (!res.ok) throw new HttpError(502, "The AI service had a problem. Try again.");
    let body;
    try {
      body = await res.json();
    } catch {
      if (controller.signal.aborted) throw late();
      return { content: "", usage: {} };
    }
    return { content: body?.choices?.[0]?.message?.content ?? "", usage: body?.usage ?? {} };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns `draft(messages)`, which asks the model and returns the checked
 * draft with what it cost. Transport errors are not retried; an answer that
 * fails the checks is asked for once more.
 */
function createDrafter({ config, fetch, now = Date.now }) {
  const ask = (messages) =>
    requestCompletion({ config, fetch, messages, maxTokens: MAX_TOKENS, deadlineMs: TIMEOUT_MS });

  return async function draft(messages) {
    if (!config.enabled)
      throw new HttpError(503, "The AI isn't set up. Add CV_AI_API_KEY in Azure.");
    const started = now();
    let promptTokens = 0;
    let completionTokens = 0;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const { content, usage } = await ask(messages);
      promptTokens += usage.prompt_tokens ?? 0;
      completionTokens += usage.completion_tokens ?? 0;
      try {
        const parsed = parseDraft(typeof content === "string" ? content : "");
        return {
          ...parsed,
          usage: {
            model: config.model,
            ms: now() - started,
            promptTokens,
            completionTokens,
            attempts: attempt,
          },
        };
      } catch (err) {
        if (!(err instanceof DraftRejected)) throw err;
      }
    }
    throw new HttpError(502, UNUSABLE);
  };
}

module.exports = {
  aiConfig,
  buildMessages,
  parseDraft,
  createDrafter,
  requestCompletion,
  DraftRejected,
};
