// CV text for projects written by the AI with no approval step (PR 5b).
// `writeProjectText` drafts one project's role line and bullets with the same
// prompt and checks as "Draft with AI", and stores them as approved text
// marked `by: "ai"`, with a hash of the facts it was written from. Text the
// owner wrote or approved herself (no `by`) is never rewritten.

const crypto = require("crypto");
const { HttpError } = require("../http");
const { stamp, STALE } = require("../personal");
const M = require("./model");
const { buildMessages } = require("./draft");

const SITE_ITEM_GONE = new HttpError(
  404,
  "That site item no longer exists. Refresh and try again.",
);

// What an AI draft may read from a site project and its case study.
const DRAFT_FACTS = [
  "description",
  "longDescription",
  "role",
  "teamSize",
  "timeline",
  "technologies",
  "keyFeatures",
  "challenge",
  "solution",
  "results",
];

const dayOf = (now) => now.toISOString().slice(0, 10);

/** Today's AI draft count; a count from an earlier UTC day is 0. */
function usedToday(docs, now) {
  const usage = docs.find((d) => d.id === M.USAGE_ID);
  return usage && usage.day === dayOf(now) ? usage.count : 0;
}

/**
 * Counts one of today's AI drafts, or refuses at the cap. The counter is
 * written on its own etag, not the CV version, so counting never makes the
 * owner's open screen stale, and parallel requests can't both take the last
 * slot.
 */
async function reserveDraft(repo, ai, now, { retry = false } = {}) {
  // Two calls at once race on the counter's etag. A manual draft refuses the
  // loser (a double click makes one call). Automatic text (`retry`: a bulk run
  // and a project save at once) reads the new count and tries again, so
  // neither is lost and the cap still holds.
  for (let tries = 1; ; tries += 1) {
    const counter = await repo.readOne(M.USAGE_ID);
    const used = usedToday(counter ? [counter.doc] : [], now);
    if (used >= ai.cap)
      throw new HttpError(
        429,
        `You've used today's ${ai.cap} AI drafts. Write this one by hand or try tomorrow.`,
      );
    const counted = { day: dayOf(now), count: used + 1 };
    try {
      await repo.swap(
        counter
          ? { ...counter.doc, ...counted, updatedAt: now.toISOString() }
          : stamp({ id: M.USAGE_ID, kind: "usage", ...counted }, now),
        counter?.etag ?? null,
      );
      return;
    } catch (err) {
      if (!retry || err !== STALE || tries >= 3) throw err;
    }
  }
}

/** What the model is told: the owner's notes, or the site project's own text. */
async function draftSubject(entry, id, projects) {
  if (entry && !entry.source)
    return { kind: "notes", title: entry.fields.title ?? "", facts: { notes: entry.sourceNotes } };
  const found = await projects(id.slice("entry.projects.".length));
  if (!found) throw SITE_ITEM_GONE;
  const record = { ...found.caseStudy, ...found.project };
  const facts = {};
  for (const field of DRAFT_FACTS) {
    const value = found.caseStudy?.[field] ?? found.project[field];
    if (value !== undefined && value !== "") facts[field] = value;
  }
  return { kind: "site", title: record.title ?? "", facts };
}

/** Up to two approved project texts, newest first, as examples of her style. */
function examplesFor(entries, id) {
  return (
    entries
      // Her own text only: the AI's would make it copy itself, drifting further each time.
      .filter(
        (e) => e.section === "projects" && e.id !== id && e.approved && e.approved.by !== "ai",
      )
      .sort((a, b) => b.approved.approvedAt.localeCompare(a.approved.approvedAt))
      .slice(0, 2)
      .map((e) => e.approved)
  );
}

/** JSON with object keys sorted, so the same facts always hash the same. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(",")}}`;
  return JSON.stringify(value ?? null);
}

/** What the text was written from: a change here means the text may be out of date. */
function factsHash(subject) {
  return crypto.createHash("sha256").update(stable(subject)).digest("hex").slice(0, 16);
}

function withDeadline(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new HttpError(504, "The AI didn't answer in time.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function logLine(log, level, message) {
  if (typeof log?.[level] === "function") log[level](message);
  else if (typeof log === "function") log(message);
}

const ownText = (entry) => Boolean(entry?.approved) && entry.approved.by !== "ai";

/** A new entry for a site project, above the others, as on a CV. */
function newProjectEntry(id, entries, now) {
  const orders = entries.filter((e) => e.section === "projects").map((e) => e.order);
  return stamp(
    {
      id,
      kind: "entry",
      section: "projects",
      source: { collection: M.SECTION_COLLECTION.projects, id: id.slice("entry.projects.".length) },
      show: true,
      order: orders.length ? Math.min(...orders) - 10 : 0,
      fields: {},
      approved: null,
      draft: null,
      sourceNotes: "",
    },
    now,
  );
}

/**
 * Writes one project's CV text with the AI, unless it is hers, hidden, or
 * written from the same facts already. Never throws for the AI, the cap or a
 * missing project: the result says what happened.
 */
async function writeProjectText({ repo, ai, drafter, projects, log }, { id, now, deadlineMs }) {
  if (!ai?.enabled) return { status: "off" };
  try {
    M.entryId(id);
  } catch {
    return { status: "invalid" };
  }
  const { docs } = await repo.read();
  const entries = docs.filter((d) => d.kind === "entry");
  const existing = entries.find((e) => e.id === id);
  if (existing?.show === false) return { status: "hidden" };
  if (ownText(existing)) return { status: "kept" };

  let subject;
  try {
    subject = await draftSubject(existing, id, projects);
  } catch (err) {
    if (err === SITE_ITEM_GONE) return { status: "gone" };
    throw err;
  }
  const hash = factsHash(subject);
  if (existing?.approved?.factsHash === hash) return { status: "unchanged" };

  try {
    await reserveDraft(repo, ai, now, { retry: true });
  } catch (err) {
    if (err?.status === 429) return { status: "capped", message: err.message };
    throw err;
  }
  let result;
  try {
    result = await withDeadline(
      drafter(buildMessages({ subject, examples: examplesFor(entries, id) })),
      deadlineMs,
    );
  } catch (err) {
    logLine(log, "warn", `cv.autoText failed: ${err?.status ?? ""} ${err?.message ?? err}`);
    const message =
      err instanceof HttpError ? err.message : "The AI couldn't write this one. Try again.";
    return { status: "failed", message };
  }
  const approved = {
    roleLine: result.roleLine,
    bullets: result.bullets,
    approvedAt: now.toISOString(),
    by: "ai",
    // What the AI flagged (claims it couldn't ground), for the owner to check.
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
    factsHash: hash,
  };

  // On the entry's own etag: the CV version doesn't move, so an open CV tab
  // isn't refused as stale. Read again so changes made meanwhile stay.
  for (let tries = 1; ; tries += 1) {
    const one = await repo.readOne(id);
    const base = one?.doc ?? newProjectEntry(id, entries, now);
    if (base.show === false) return { status: "hidden" };
    if (ownText(base)) return { status: "kept" };
    const entry = { ...base, approved, updatedAt: now.toISOString() };
    try {
      await repo.swap(entry, one?.etag ?? null);
      return { status: "written", entry };
    } catch (err) {
      if (err !== STALE || tries >= 3) throw err;
    }
  }
}

module.exports = {
  withDeadline,
  DRAFT_FACTS,
  SITE_ITEM_GONE,
  dayOf,
  usedToday,
  reserveDraft,
  draftSubject,
  examplesFor,
  factsHash,
  writeProjectText,
};
