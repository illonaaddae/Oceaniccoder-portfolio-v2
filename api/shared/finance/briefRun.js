/* global module, require */
// Writing one payday brief, for the Finance button (by: "owner") and the
// daily job on her payday (by: "payday"). The month's count goes up before
// the AI is called, on the counter's own etag, so parallel presses can't get
// past the cap, and a failed call still counts. Briefs and the counter are
// written outside the ledger version, so writing one never makes an open
// form stale.

const { HttpError } = require("../http");
const { STALE, stamp } = require("../personal");
const B = require("./brief");
const { allowList } = require("./institutions");
const { paydayOn } = require("./plan");

const SOURCES_MAX = 10;
const SUGGESTIONS_MAX = 20_000;

const monthOfDate = (now) => now.toISOString().slice(0, 7);
const dayOf = (now) => now.toISOString().slice(0, 10);
const countId = (month) => `brief-count-${month}`;

function previousMonth(month) {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Why the brief can't be written, or null. */
function notSetUp(config) {
  if (config.off) return "The brief is switched off (FINANCE_AI=off).";
  if (!config.enabled) return "The brief isn't set up. Add CV_AI_API_KEY in Azure.";
  return null;
}

/** This month's briefs and last month's, newest first, and how many are left this month. */
function briefsFor(docs, config, now) {
  const month = monthOfDate(now);
  const months = new Set([month, previousMonth(month)]);
  const briefs = docs
    .filter((d) => d.kind === "brief" && months.has(d.month))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const used = docs.find((d) => d.id === countId(month))?.n ?? 0;
  return { briefs, briefsLeft: Math.max(0, config.cap - used) };
}

/** Takes one of the month's briefs, or throws 429 at the cap or when another press got there first. */
async function reserve(repo, config, month, now) {
  const counter = await repo.readOne(countId(month));
  const used = counter?.doc.n ?? 0;
  if (used >= config.cap)
    throw new HttpError(
      429,
      `You've had this month's ${config.cap} briefs. The next comes on payday next month.`,
    );
  const n = used + 1;
  try {
    await repo.swap(
      counter
        ? { ...counter.doc, n, updatedAt: now.toISOString() }
        : stamp({ id: countId(month), kind: "brief-count", month, n }, now),
      counter?.etag ?? null,
    );
  } catch (err) {
    if (err !== STALE) throw err;
    throw new HttpError(429, "A brief is already being written. Wait for it, then try again.");
  }
  return n;
}

/**
 * Writes one brief: `{ brief, left }`. `docs` is the ledger as just read.
 * Errors from the AI are logged and passed on; the count stays used.
 */
async function writeBriefFor({ repo, config, fetch, log }, { docs, now, by }) {
  const reason = notSetUp(config);
  if (reason) throw new HttpError(503, reason);
  const profile = docs.find((d) => d.kind === "profile");
  if (!profile) throw new HttpError(400, "Set up your payday plan first, in Plan settings.");
  const month = monthOfDate(now);
  const today = dayOf(now);
  const n = await reserve(repo, config, month, now);

  const data = { funds: [], txns: [], expected: [], plans: [], rates: [] };
  for (const d of docs) {
    if (d.kind === "fund") data.funds.push(d);
    else if (d.kind === "txn") data.txns.push(d);
    else if (d.kind === "expected") data.expected.push(d);
    else if (d.kind === "plan") data.plans.push(d);
    else if (d.kind === "rate") data.rates.push(d);
  }
  data.rates.sort((a, b) => a.day.localeCompare(b.day));
  const allow = allowList(docs);
  const facts = B.briefFacts({ data, profile, today });
  const body = B.buildBriefRequest(facts, allow, today);

  const started = Date.now();
  let result;
  try {
    result = await B.requestBrief({ config, fetch, body });
  } catch (err) {
    log?.warn?.(`finance.brief failed: ${err.status ?? 500} ${err.detail ?? ""}`.trim());
    throw err;
  }
  const checked = B.checkBrief(result.json, allow, today);
  const usage = result.usage;
  log?.info?.(
    `finance.brief model=${config.model} ms=${Date.now() - started} ` +
      `in=${usage.promptTokenCount ?? 0} out=${usage.candidatesTokenCount ?? 0}`,
  );
  const brief = stamp(
    {
      id: `brief-${month}-${n}`,
      kind: "brief",
      month,
      // The payday whose split it describes: next month's once this month's has passed.
      planMonth: facts.month,
      by,
      model: config.model,
      ...checked,
      sources: result.grounding.chunks.slice(0, SOURCES_MAX),
      suggestionsHtml:
        result.grounding.suggestionsHtml.length <= SUGGESTIONS_MAX
          ? result.grounding.suggestionsHtml
          : "",
    },
    now,
  );
  await repo.swap(brief, null);
  return { brief, left: Math.max(0, config.cap - n) };
}

/**
 * The daily job: writes a brief only on her payday (the month's last day when
 * her payday is later than the month has days) when the month has none yet.
 * A payday marker is created first, so a retry or a second run that day
 * writes nothing.
 */
async function writePaydayBrief(deps, now) {
  const reason = notSetUp(deps.config);
  if (reason) return { skipped: "off" };
  const { docs } = await deps.repo.read();
  const profile = docs.find((d) => d.kind === "profile");
  if (!profile) return { skipped: "no plan" };
  const month = monthOfDate(now);
  if (dayOf(now) !== paydayOn(profile, month)) return { skipped: "not payday" };
  if (docs.some((d) => d.kind === "brief" && d.month === month)) return { skipped: "done" };
  try {
    await deps.repo.swap(
      stamp({ id: `brief-payday-${month}`, kind: "brief-payday", month }, now),
      null,
    );
  } catch (err) {
    if (err === STALE) return { skipped: "done" };
    throw err;
  }
  try {
    const { brief } = await writeBriefFor(deps, { docs, now, by: "payday" });
    return { written: brief.id };
  } catch (err) {
    // She already had the month's briefs by hand: nothing is owed.
    if (err.status === 429) return { skipped: "cap" };
    throw err;
  }
}

module.exports = { writeBriefFor, writePaydayBrief, briefsFor, notSetUp };
