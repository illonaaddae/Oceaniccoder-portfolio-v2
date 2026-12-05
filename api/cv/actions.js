// The /api/cv actions. Each takes ({ repo, sites }, input, now) and returns
// the response body. `repo` is the CV store (shared/cv/repo.js), `sites()`
// reads the site records entries link to. Validation lives in
// shared/cv/model.js and the join with the site in shared/cv/resolve.js.
//
// `preview` also takes `render` (shared/cv/render.js renderCv), which turns
// the resolved CV into PDF bytes.
//
// Every write carries `version`, the CV store version the client's screen
// was loaded from (load returns it), and is refused when the store has moved
// on since: the client sends whole records, so a stale screen would otherwise
// put old values back over newer ones.

const { HttpError } = require("../shared/http");
const { newId } = require("../shared/cosmos");
const { readForWrite: readVersioned, stamp } = require("../shared/personal");
const M = require("../shared/cv/model");
const { resolveCv, sectionItems, shownByDefault } = require("../shared/cv/resolve");
const { buildMessages } = require("../shared/cv/draft");

const ENTRY_GONE = new HttpError(404, "That CV entry no longer exists. Refresh and try again.");
const SITE_ITEM_GONE = new HttpError(
  404,
  "That site item no longer exists. Refresh and try again.",
);

function readForWrite(repo, input) {
  return readVersioned(repo, input, "CV");
}

function split(docs) {
  return {
    profile: docs.find((d) => d.kind === "profile" && d.id === M.PROFILE_ID) ?? null,
    entries: docs.filter((d) => d.kind === "entry"),
  };
}

function touch(doc, fields, now) {
  return { ...doc, ...fields, updatedAt: now.toISOString() };
}

/** An order above every entry in the section: new things go to the top, as on a CV. */
function topOrder(entries, section) {
  const orders = entries.filter((e) => e.section === section).map((e) => e.order);
  return orders.length ? Math.min(...orders) - 10 : 0;
}

function newEntry(fields, now) {
  return stamp(
    {
      kind: "entry",
      fields: {},
      approved: null,
      draft: null,
      sourceNotes: "",
      ...fields,
    },
    now,
  );
}

function checkRoom(entries, section) {
  if (entries.filter((e) => e.section === section).length >= M.MAX_SECTION_ENTRIES)
    throw new HttpError(
      409,
      `The ${section} section is full (${M.MAX_SECTION_ENTRIES} entries). Delete one first.`,
    );
}

/**
 * Each section's items in CV order, shown or not, then its orphans: the list
 * the CV tab shows and sends back to `reorder`. Sorting stays here, in one
 * place, so the tab can't drift from the CV.
 */
function sectionLists(entries, sources) {
  return Object.fromEntries(
    M.SECTIONS.map((section) => {
      const { items, orphans } = sectionItems(section, entries, sources);
      return [
        section,
        [
          ...items.map(({ id, show }) => ({ id, show, orphan: false })),
          ...orphans.map((entry) => ({ id: entry.id, show: entry.show !== false, orphan: true })),
        ],
      ];
    }),
  );
}

/** Today's AI draft count; a count from an earlier UTC day is 0. */
function usedToday(docs, now) {
  const usage = docs.find((d) => d.id === M.USAGE_ID);
  return usage && usage.day === dayOf(now) ? usage.count : 0;
}

const dayOf = (now) => now.toISOString().slice(0, 10);

/** Azure's context.log is a function with .info/.warn; tests may pass less. */
function logLine(log, level, message) {
  if (typeof log?.[level] === "function") log[level](message);
  else if (typeof log === "function") log(message);
}

async function load({ repo, sites, ai }, _input, now) {
  const [{ docs, version }, sources] = await Promise.all([repo.read(), sites()]);
  const store = split(docs);
  const { warnings } = resolveCv(store, sources);
  return {
    ai: { enabled: Boolean(ai?.enabled), used: usedToday(docs, now), cap: ai?.cap ?? 0 },
    profile: store.profile,
    entries: store.entries,
    sources,
    sections: sectionLists(store.entries, sources),
    warnings,
    version,
  };
}

async function saveProfile({ repo }, input, now) {
  const fields = M.parseProfile(input.profile);
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).profile;
  if (existing) {
    const profile = touch(existing, fields, now);
    await repo.write({ replace: [profile] }, version);
    return { profile };
  }
  const profile = stamp({ id: M.PROFILE_ID, kind: "profile", ...fields }, now);
  await repo.write({ create: [profile] }, version);
  return { profile };
}

/**
 * Creates or replaces one entry. A linked entry's id comes from its site
 * record; a CV-only entry gets a new id unless it is an edit. The AI draft is
 * kept as it was, and an unchanged approval keeps its approval time.
 */
async function saveEntry({ repo, sites }, input, now) {
  const parsed = M.parseEntry(input.entry);
  const givenId = input.entry.id === undefined ? undefined : M.entryId(input.entry.id);
  const { docs, version } = await readForWrite(repo, input);
  const { entries } = split(docs);

  let id;
  let existing;
  if (parsed.source) {
    id = M.entryIdFor(parsed.section, parsed.source.id);
    if (givenId !== undefined && givenId !== id)
      throw new HttpError(400, "That entry id doesn't match its site item.");
    existing = entries.find((e) => e.id === id);
    if (!existing) {
      const records = (await sites())[parsed.source.collection] ?? [];
      if (!records.some((r) => r.$id === parsed.source.id)) throw SITE_ITEM_GONE;
    }
  } else if (givenId !== undefined) {
    id = givenId;
    existing = entries.find((e) => e.id === id);
    if (!existing) throw ENTRY_GONE;
    if (existing.source)
      throw new HttpError(400, "A site item's entry can't become a CV-only entry.");
    if (existing.section !== parsed.section)
      throw new HttpError(400, "A CV-only entry can't move to another section.");
  } else {
    id = M.entryIdFor(parsed.section, `cv-${newId()}`);
  }

  const sameApproval =
    parsed.approved &&
    existing?.approved &&
    JSON.stringify([parsed.approved.roleLine, parsed.approved.bullets]) ===
      JSON.stringify([existing.approved.roleLine, existing.approved.bullets]);
  const approved = parsed.approved
    ? {
        ...parsed.approved,
        approvedAt: sameApproval ? existing.approved.approvedAt : now.toISOString(),
      }
    : null;
  const fields = {
    section: parsed.section,
    source: parsed.source,
    show: parsed.show,
    order: parsed.order ?? existing?.order ?? topOrder(entries, parsed.section),
    fields: parsed.fields,
    approved,
    sourceNotes: parsed.sourceNotes,
  };

  if (existing) {
    const entry = touch(existing, fields, now);
    await repo.write({ replace: [entry] }, version);
    return { entry };
  }
  checkRoom(entries, parsed.section);
  const entry = newEntry({ id, ...fields }, now);
  await repo.write({ create: [entry] }, version);
  return { entry };
}

/** Shows or hides one item. A site item with no entry yet gets one. */
async function setShown({ repo, sites }, input, now) {
  const id = M.entryId(input.id);
  if (typeof input.show !== "boolean") throw new HttpError(400, "Show must be true or false.");
  const { docs, version } = await readForWrite(repo, input);
  const { entries } = split(docs);

  const existing = entries.find((e) => e.id === id);
  if (existing) {
    const entry = touch(existing, { show: input.show }, now);
    await repo.write({ replace: [entry] }, version);
    return { entry };
  }
  const section = id.split(".")[1];
  const { items } = sectionItems(section, entries, await sites());
  const item = items.find((i) => i.id === id && !i.entry);
  if (!item) throw ENTRY_GONE;
  checkRoom(entries, section);
  const entry = newEntry(
    {
      id,
      section,
      source: { collection: M.SECTION_COLLECTION[section], id: item.record.$id },
      show: input.show,
      order: topOrder(entries, section),
    },
    now,
  );
  await repo.write({ create: [entry] }, version);
  return { entry };
}

/**
 * Puts a section in the given order. `ids` must be every item of the section
 * as load showed it: entries (orphans included) and site items with no entry
 * yet, which get one here, shown as they were.
 */
async function reorder({ repo, sites }, input, now) {
  const { section, ids } = M.parseReorder(input);
  const { docs, version } = await readForWrite(repo, input);
  const { entries } = split(docs);
  const { items, orphans } = sectionItems(section, entries, await sites());

  const byId = new Map([
    ...items.map((i) => [i.id, i]),
    ...orphans.map((entry) => [entry.id, { id: entry.id, entry, record: null }]),
  ]);
  if (ids.length !== byId.size || ids.some((id) => !byId.has(id)))
    throw new HttpError(
      409,
      "This section changed since it loaded, so it can't be reordered. Refresh and try again.",
    );

  const create = [];
  const replace = [];
  const ordered = ids.map((id, index) => {
    const { entry, record } = byId.get(id);
    const order = (index + 1) * 10;
    if (!entry) {
      const created = newEntry(
        {
          id,
          section,
          source: { collection: M.SECTION_COLLECTION[section], id: record.$id },
          show: shownByDefault(section, record),
          order,
        },
        now,
      );
      create.push(created);
      return created;
    }
    if (entry.order === order) return entry;
    const moved = touch(entry, { order }, now);
    replace.push(moved);
    return moved;
  });
  if (create.length || replace.length) await repo.write({ create, replace }, version);
  return { entries: ordered };
}

/**
 * Deletes a CV-only entry, or an entry whose site item is gone. An entry for
 * a live site item can only be hidden: without it the item would come back
 * on the CV by default.
 */
async function deleteEntry({ repo, sites }, input) {
  const id = M.entryId(input.id);
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).entries.find((e) => e.id === id);
  if (!existing) throw ENTRY_GONE;
  if (existing.source) {
    const records = (await sites())[existing.source.collection] ?? [];
    if (records.some((r) => r.$id === existing.source.id))
      throw new HttpError(
        409,
        "This entry comes from a site item. Hide it instead, or delete the item on the site.",
      );
  }
  await repo.write({ remove: [id] }, version);
  return { deleted: id };
}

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

function projectId(input) {
  const id = M.entryId(input.id);
  if (id.split(".")[1] !== "projects")
    throw new HttpError(400, "Only projects can be drafted with AI.");
  return id;
}

/** The entry for `id`, or a new shown one for a site item that has none yet. */
function entryOrNew(entries, id, now) {
  const existing = entries.find((e) => e.id === id);
  if (existing) return { entry: existing, isNew: false };
  const sourceId = id.slice("entry.projects.".length);
  return {
    entry: newEntry(
      {
        id,
        section: "projects",
        source: { collection: M.SECTION_COLLECTION.projects, id: sourceId },
        show: true,
        order: topOrder(entries, "projects"),
      },
      now,
    ),
    isNew: true,
  };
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

/**
 * Asks the AI for a project's role line and bullets and keeps them as a
 * draft, never as approved text. The day's count goes up before the call,
 * on the counter's own etag, so parallel clicks can't get past the cap: one
 * write wins, the others are refused before they reach the AI. A failed call still
 * counts. The draft is put on the entry as it is after the call, so changes
 * made meanwhile stay.
 */
async function draft({ repo, ai, drafter, projects, limiter, log }, input, now) {
  if (!limiter("cv-draft", 1, now.getTime()))
    throw new HttpError(429, "Wait a moment before drafting again.");
  if (!ai?.enabled) throw new HttpError(503, "The AI isn't set up. Add CV_AI_API_KEY in Azure.");
  const id = projectId(input);

  const { docs } = await readForWrite(repo, input);
  // The counter is written on its own etag, not the CV version, so counting a
  // draft never makes the owner's open screen stale.
  const counter = await repo.readOne(M.USAGE_ID);
  const used = usedToday(counter ? [counter.doc] : [], now);
  if (used >= ai.cap)
    throw new HttpError(
      429,
      `You've used today's ${ai.cap} AI drafts. Write this one by hand or try tomorrow.`,
    );
  const counted = { day: dayOf(now), count: used + 1 };
  await repo.swap(
    counter
      ? touch(counter.doc, counted, now)
      : stamp({ id: M.USAGE_ID, kind: "usage", ...counted }, now),
    counter?.etag ?? null,
  );

  const entries = split(docs).entries;
  const subject = await draftSubject(
    entries.find((e) => e.id === id),
    id,
    projects,
  );
  const examples = entries
    .filter((e) => e.section === "projects" && e.id !== id && e.approved)
    .sort((a, b) => b.approved.approvedAt.localeCompare(a.approved.approvedAt))
    .slice(0, 2)
    .map((e) => e.approved);

  let result;
  try {
    result = await drafter(buildMessages({ subject, examples }));
  } catch (err) {
    logLine(log, "warn", `cv.draft failed: ${err.status ?? 500}`);
    throw err;
  }
  const { usage: cost, ...text } = result;
  logLine(
    log,
    "info",
    `cv.draft model=${cost.model} ms=${cost.ms} attempts=${cost.attempts} ` +
      `in=${cost.promptTokens} out=${cost.completionTokens}`,
  );

  const stored = { ...text, createdAt: now.toISOString() };
  for (let attempt = 1; ; attempt += 1) {
    const current = await repo.read();
    const { entry, isNew } = entryOrNew(split(current.docs).entries, id, now);
    const drafted = isNew ? { ...entry, draft: stored } : touch(entry, { draft: stored }, now);
    try {
      await repo.write(isNew ? { create: [drafted] } : { replace: [drafted] }, current.version);
      return { entry: drafted };
    } catch (err) {
      if (attempt >= 2 || err.status !== 409) throw err;
    }
  }
}

/** Stores the owner's edit of the draft as the approved text and clears the draft. */
async function approveDraft({ repo }, input, now) {
  const id = projectId(input);
  const text = M.parseDraftApproval(input, "projects");
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).entries.find((e) => e.id === id);
  if (!existing) throw ENTRY_GONE;
  if (!existing.draft)
    throw new HttpError(409, "There is no draft to approve. Refresh and try again.");
  const entry = touch(
    existing,
    { approved: { ...text, approvedAt: now.toISOString() }, draft: null },
    now,
  );
  await repo.write({ replace: [entry] }, version);
  return { entry };
}

/** Throws the draft away; approved text stays. */
async function discardDraft({ repo }, input, now) {
  const id = projectId(input);
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).entries.find((e) => e.id === id);
  if (!existing) throw ENTRY_GONE;
  const entry = touch(existing, { draft: null }, now);
  await repo.write({ replace: [entry] }, version);
  return { entry };
}

// A 3-page CV with subset fonts is well under 200 KB. The cap keeps a runaway
// render from sending megabytes of base64 through the SWA proxy.
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

const CV_LISTS = [
  "education",
  "awards",
  "experience",
  "projects",
  "certifications",
  "coCurricular",
  "skills",
];

function hasContent(cv) {
  return Boolean(cv.header.name.trim()) || CV_LISTS.some((list) => cv[list].length > 0);
}

/**
 * Builds the CV as it would publish now, without storing it: the store and
 * the site joined by resolveCv, drawn by `render`. Warnings are the join's
 * (waiting for approval, orphans) then the layout's (overflow, page count).
 */
async function preview({ repo, sites, render }, _input, now) {
  const [{ docs }, sources] = await Promise.all([repo.read(), sites()]);
  const { cv, warnings } = resolveCv(split(docs), sources);
  if (!hasContent(cv))
    throw new HttpError(422, "There is nothing to put on the CV yet. Add your profile first.");
  const { pdf, pages, warnings: layoutWarnings } = await render(cv, { creationDate: now });
  if (pdf.length > MAX_PREVIEW_BYTES)
    throw new HttpError(500, "The preview came out too large to show. Try again later.");
  return {
    pdfBase64: pdf.toString("base64"),
    pages,
    warnings: [
      ...warnings,
      ...layoutWarnings.map(({ code, message }) => ({ code, entryId: null, message })),
    ],
  };
}

module.exports = {
  load,
  saveProfile,
  saveEntry,
  setShown,
  reorder,
  deleteEntry,
  preview,
  draft,
  approveDraft,
  discardDraft,
};
