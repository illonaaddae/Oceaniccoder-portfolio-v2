/* global module, require, process, setTimeout, clearTimeout, AbortController */
// The payday brief: what goes to the AI, the one OpenAI call with web search,
// and the check of its answer before anything is stored or shown.
//
// The prompt carries amounts only, worked out from the payday plan: no fund
// names, notes, institutions she uses, categories, client names or quotes.
// The answer may only name institutions on the allow-list (licensed by the
// Bank of Ghana, the SEC Ghana or the NPRA, or the Ghana Stock Exchange);
// every option needs an https source, a rate and the date it was checked.
// It is a starting list for her review, not financial advice.

const { HttpError } = require("../http");
const { paydayPlan, nextPaydayMonth, fundBalances } = require("./plan");

const OPENAI_RESPONSES = "https://api.openai.com/v1/responses";
const DEFAULTS = { model: "gpt-4.1-mini", cap: 3 };
// A brief is well under this; the cap bounds what one call can cost.
const MAX_OUTPUT_TOKENS = 4000;
// Each web search is billed on its own; this many is plenty for one brief.
const MAX_SEARCHES = 6;
const TIMEOUT_MS = 40_000;
const KINDS = [
  "tbill",
  "fixed_deposit",
  "money_market",
  "bond",
  "unit_trust",
  "mutual_fund",
  "shares",
];
const POTS = ["shortTerm", "longTerm"];
const MAX = { split: 1200, cedi: 600, product: 120, fit: 300, title: 120, options: 6, learn: 2 };

const UNUSABLE = "The AI's answer couldn't be used. Try again.";

/** The brief's settings: on with the OpenAI key unless FINANCE_AI=off. */
function briefConfig(env = process.env) {
  const cap = Number(env.FINANCE_BRIEF_MONTHLY_CAP);
  const off = env.FINANCE_AI === "off";
  return {
    enabled: Boolean(env.OPENAI_API_KEY) && !off,
    off,
    apiKey: env.OPENAI_API_KEY || "",
    model: env.FINANCE_AI_MODEL || DEFAULTS.model,
    cap: Number.isInteger(cap) && cap > 0 ? cap : DEFAULTS.cap,
  };
}

const cedis = (minor) => Math.round(minor) / 100;

/**
 * What the AI is told: the plan for the next payday, in cedis, by line key.
 * Nothing here is a name or a note; the facts are picked field by field.
 */
function briefFacts({ data, profile, today }) {
  const month = nextPaydayMonth(profile, today);
  const plan = paydayPlan(data, profile, month, today);
  const balances = fundBalances(data.txns);
  // A monthly plan's line with pots holds what its pots' funds hold; any
  // other line, what the profile's fund for it holds.
  const pot = (key, fundId) => {
    const line = plan.lines.find((l) => l.key === key);
    const fundIds = line?.pots?.length
      ? [...new Set(line.pots.map((p) => p.fundId).filter(Boolean))]
      : [fundId];
    return {
      thisPaydayCedis: cedis(line?.amountMinor ?? 0),
      balanceCedis: cedis(fundIds.reduce((sum, id) => sum + (balances.get(id) ?? 0), 0)),
    };
  };
  return {
    month,
    salaryCedis: cedis(plan.salaryMinor),
    split: plan.lines.map((l) => ({ line: l.key, cedis: cedis(l.amountMinor) })),
    shortfallCedis: cedis(plan.shortfallMinor),
    pots: {
      shortTerm: pot("shortTerm", profile.shortTermFundId),
      longTerm: pot("longTerm", profile.longTermFundId),
    },
    emergency: {
      balanceCedis: cedis(plan.emergency.balanceMinor),
      goalCedis: cedis(plan.emergency.targetMinor),
      monthsCovered: plan.emergency.monthsCovered,
    },
    rent:
      plan.rent && !plan.rent.needsSetup
        ? {
            stillNeededCedis: cedis(plan.rent.stillNeededMinor),
            paydaysLeft: plan.rent.paydaysLeft,
            atRisk: plan.rent.atRisk,
          }
        : null,
  };
}

const SYSTEM = [
  "You write a short monthly money brief for one person in Ghana, paid in Ghana cedis.",
  "Search the web for current rates. Reply with JSON only, in the given schema.",
  "Rules:",
  "- split: this month's split in plain words, from the facts given. Under 120 words.",
  "- pots: for shortTerm (money needed within about a year, easy to withdraw) and longTerm",
  "  (years), 2 to 4 current options each in Ghana: Treasury bills (91, 182, 364 days), fixed",
  "  deposits, money market funds, bonds, mutual and unit trust funds, Ghana Stock Exchange shares.",
  "- Only use institutions from the given list, by their id. Never name any other bank, fund,",
  "  app or broker. If you can't find a current rate for one, leave it out.",
  "- Each option: the product's name, its kind, its yearly rate in percent, the date that rate",
  "  was published (YYYY-MM-DD, not after today), the https page you found it on, and one",
  "  sentence on how it fits the pot.",
  "- minimumGhs: the smallest amount in GH₵ the provider says it accepts, with minimumSourceUrl the https page on the provider's own website that says it. If its own site doesn't say, both null.",
  "- learn: one or two https links (video or article) for a beginner, on what fits this month.",
  "- cedi: two sentences on the cedi against the US dollar, pound and euro this month.",
  "- Plain words. No promises of returns. This is not financial advice.",
].join("\n");

const SCHEMA = {
  type: "object",
  properties: {
    split: { type: "string" },
    pots: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pot: { type: "string", enum: POTS },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                institutionId: { type: "string" },
                product: { type: "string" },
                kind: { type: "string", enum: KINDS },
                ratePct: { type: "number" },
                rateAsOf: { type: "string", description: "YYYY-MM-DD" },
                sourceUrl: { type: "string" },
                fit: { type: "string" },
                minimumGhs: { type: ["number", "null"] },
                minimumSourceUrl: { type: ["string", "null"] },
              },
              additionalProperties: false,
              required: [
                "institutionId",
                "product",
                "kind",
                "ratePct",
                "rateAsOf",
                "sourceUrl",
                "fit",
                "minimumGhs",
                "minimumSourceUrl",
              ],
            },
          },
        },
        additionalProperties: false,
        required: ["pot", "options"],
      },
    },
    learn: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, url: { type: "string" } },
        additionalProperties: false,
        required: ["title", "url"],
      },
    },
    cedi: { type: "string" },
  },
  additionalProperties: false,
  required: ["split", "pots", "learn", "cedi"],
};

/**
 * The Responses API body, without the model: rules, facts, the allow-list,
 * web search from Ghana and the strict JSON schema. Not stored at OpenAI.
 */
function buildBriefRequest(facts, allowList, today) {
  const institutions = allowList.map(({ id, name, regulator, kinds }) => ({
    id,
    name,
    regulator,
    kinds,
  }));
  const text = [
    `Today is ${today}.`,
    `This month's facts (amounts in GH₵): ${JSON.stringify(facts)}`,
    `Institutions you may use (id, name, regulator, what they offer): ${JSON.stringify(institutions)}`,
  ].join("\n");
  return {
    instructions: SYSTEM,
    input: [{ role: "user", content: text }],
    tools: [{ type: "web_search", user_location: { type: "approximate", country: "GH" } }],
    text: { format: { type: "json_schema", name: "payday_brief", strict: true, schema: SCHEMA } },
    max_output_tokens: MAX_OUTPUT_TOKENS,
    max_tool_calls: MAX_SEARCHES,
    store: false,
  };
}

function parseJson(text) {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text.trim());
  try {
    return JSON.parse(fenced ? fenced[1] : text.trim());
  } catch {
    throw new HttpError(502, UNUSABLE);
  }
}

/** The longest link kept; anything longer isn't a real page address. */
const URL_MAX = 2000;

function isHttps(value) {
  if (typeof value !== "string" || value.length > URL_MAX) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** The pages the answer cites, https only, each once. */
function citedPages(content) {
  const seen = new Map();
  for (const part of content)
    for (const note of part?.annotations ?? []) {
      if (note?.type !== "url_citation" || !isHttps(note.url) || seen.has(note.url)) continue;
      seen.set(note.url, { title: clip(note.title, MAX.title) || note.url, uri: note.url });
    }
  return [...seen.values()];
}

/**
 * One Responses API call with web search: `{ json, sources, usage }`, or an
 * HttpError she can act on. The key goes in a header, never the URL. The
 * deadline covers sending, waiting and reading.
 */
async function requestBrief({ config, fetch, body, deadlineMs = TIMEOUT_MS }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  const late = () => new HttpError(503, "The AI didn't answer in time. Try again.");
  try {
    let res;
    try {
      res = await fetch(OPENAI_RESPONSES, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, model: config.model }),
        signal: controller.signal,
      });
    } catch {
      throw late();
    }
    if (res.status === 429)
      throw new HttpError(
        503,
        "The AI is busy or the OpenAI account is out of credit. Try again later.",
      );
    if (res.status === 401 || res.status === 403)
      throw new HttpError(502, "The AI refused the key. Check OPENAI_API_KEY.");
    if (!res.ok) {
      const err = new HttpError(502, "The AI service had a problem. Try again.");
      // OpenAI's own status and message, for the log (the key is in a header, not here).
      let said = "";
      try {
        said = typeof res.text === "function" ? await res.text() : "";
      } catch {
        said = "";
      }
      err.detail = `${res.status} ${clip(said, 200)}`.trim();
      throw err;
    }
    let answer;
    try {
      answer = await res.json();
    } catch {
      if (controller.signal.aborted) throw late();
      throw new HttpError(502, UNUSABLE);
    }
    // Why an answer couldn't be used goes to the log, never the answer's own text.
    const unusable = (why) => Object.assign(new HttpError(502, UNUSABLE), { detail: why });
    // A cut-off answer (token cap, content filter) is half a JSON object.
    if (answer?.status !== "completed")
      throw unusable(
        `${clip(answer?.status, 20) || "no status"} ${clip(answer?.incomplete_details?.reason, 40)}`.trim(),
      );
    const content = (Array.isArray(answer.output) ? answer.output : [])
      .filter((item) => item?.type === "message")
      .flatMap((item) => (Array.isArray(item.content) ? item.content : []));
    if (content.some((part) => part?.type === "refusal")) throw unusable("refused");
    const text = content
      .filter((part) => part?.type === "output_text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
    return {
      json: parseJson(text),
      sources: citedPages(content),
      usage: { in: answer.usage?.input_tokens ?? 0, out: answer.usage?.output_tokens ?? 0 },
    };
  } finally {
    clearTimeout(timer);
  }
}

// Control characters in the AI's text are replaced, never shown.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]+/g;

/** Trimmed text on one line, cut to `max`; "" for anything that isn't text. */
function clip(value, max) {
  if (typeof value !== "string") return "";
  const out = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
}

/** A real day "YYYY-MM-DD"; "2026-12-00" or "2026-13-01" is not one (and doesn't throw). */
function isDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

const MAX_MINIMUM_GHS = 10_000_000;

/** An https page on the institution's own site: its host or a subdomain of it, never a look-alike. */
function onOwnSite(url, institutionUrl) {
  if (!isHttps(url) || !isHttps(institutionUrl)) return false;
  const host = (u) => new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  const page = host(url);
  const own = host(institutionUrl);
  return page === own || page.endsWith(`.${own}`);
}

/** The minimum amount, only when it came from the provider's own site. */
function minimumOf(o, institution) {
  const amount = o.minimumGhs;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return {};
  if (amount <= 0 || amount >= MAX_MINIMUM_GHS) return {};
  if (!onOwnSite(o.minimumSourceUrl, institution.url)) return {};
  return { minimumGhs: amount, minimumSourceUrl: o.minimumSourceUrl };
}

function checkOption(o, byId, today) {
  if (!o || typeof o !== "object") return null;
  const institution = byId.get(o.institutionId);
  if (!institution || !institution.kinds.includes(o.kind)) return null;
  const product = clip(o.product, MAX.product);
  const rate = o.ratePct;
  if (!product || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0 || rate >= 100)
    return null;
  if (!isDay(o.rateAsOf) || o.rateAsOf > today) return null;
  if (!isHttps(o.sourceUrl)) return null;
  return {
    institutionId: institution.id,
    product,
    kind: o.kind,
    ratePct: rate,
    rateAsOf: o.rateAsOf,
    sourceUrl: o.sourceUrl,
    // The institution's own site from the list, never a link the AI chose:
    // a look-alike site under a licensed name is what the list is there to stop.
    providerUrl: institution.url,
    fit: clip(o.fit, MAX.fit),
    institutionName: institution.name,
    regulator: institution.regulator,
    ...minimumOf(o, institution),
  };
}

/**
 * The brief as stored and shown, or HttpError 502. Options from institutions
 * not on the list, for products the list doesn't give them, or without an
 * https source, a rate and a date checked are dropped; so are non-https
 * learning links.
 */
function checkBrief(json, allowList, today) {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new HttpError(502, UNUSABLE);
  const split = clip(json.split, MAX.split);
  if (!split) throw new HttpError(502, UNUSABLE);
  const byId = new Map(allowList.map((i) => [i.id, i]));
  const given = Array.isArray(json.pots) ? json.pots : [];
  const pots = POTS.map((pot) => {
    const options = given
      .filter((p) => p && p.pot === pot && Array.isArray(p.options))
      .flatMap((p) => p.options)
      .map((o) => checkOption(o, byId, today))
      .filter(Boolean)
      .slice(0, MAX.options);
    return { pot, options };
  });
  const learn = (Array.isArray(json.learn) ? json.learn : [])
    .filter((l) => l && isHttps(l.url) && clip(l.title, MAX.title))
    .slice(0, MAX.learn)
    .map((l) => ({ title: clip(l.title, MAX.title), url: l.url }));
  return { split, pots, learn, cedi: clip(json.cedi, MAX.cedi) };
}

module.exports = {
  briefConfig,
  briefFacts,
  buildBriefRequest,
  requestBrief,
  checkBrief,
  isHttps,
  OPENAI_RESPONSES,
  KINDS,
};
