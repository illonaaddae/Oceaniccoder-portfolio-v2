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
const {
  split,
  hasContent,
  PUBLISH_ID,
  publishCv,
  rollbackCv,
  setAutoUpdate: setAuto,
  updatePublic: updatePublicCv,
  publishSummary,
} = require("../shared/cv/publish");
const { buildMessages } = require("../shared/cv/draft");
const {
  draftSubject,
  reserveDraft,
  usedToday,
  examplesFor,
  writeProjectText,
} = require("../shared/cv/autoText");
const { splitContacts, nameFromFirstLine, restoreBullets } = require("../shared/cv/importer");
const { matchProposal } = require("../shared/cv/importMatch");

const ENTRY_GONE = new HttpError(404, "That CV entry no longer exists. Refresh and try again.");
const SITE_ITEM_GONE = new HttpError(
  404,
  "That site item no longer exists. Refresh and try again.",
);

function readForWrite(repo, input) {
  return readVersioned(repo, input, "CV");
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

/** Azure's context.log is a function with .info/.warn; tests may pass less. */
function logLine(log, level, message) {
  if (typeof log?.[level] === "function") log[level](message);
  else if (typeof log === "function") log(message);
}

async function load({ repo, sites, ai, store: files }, _input, now) {
  const [{ docs, version }, sources] = await Promise.all([repo.read(), sites()]);
  const store = split(docs);
  const { warnings } = resolveCv(store, sources);
  const pointer = docs.find((d) => d.id === PUBLISH_ID) ?? null;
  return {
    ai: {
      enabled: Boolean(ai?.enabled),
      used: usedToday(docs, now),
      cap: ai?.cap ?? 0,
      service: ai?.service,
    },
    profile: store.profile,
    entries: store.entries,
    sources,
    sections: sectionLists(store.entries, sources),
    warnings,
    publish: pointer && files ? publishSummary(pointer, files) : null,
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

function projectId(input) {
  const id = M.entryId(input.id);
  if (id.split(".")[1] !== "projects")
    throw new HttpError(400, "Only projects can be drafted with AI.");
  return id;
}

/** An entry id in a section with a role line and bullets (experience, projects). */
function textEntryId(input) {
  const id = M.entryId(input.id);
  if (!M.TEXT_SECTIONS.has(id.split(".")[1]))
    throw new HttpError(400, "Only experience and projects have drafts.");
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
  await reserveDraft(repo, ai, now);

  const entries = split(docs).entries;
  const subject = await draftSubject(
    entries.find((e) => e.id === id),
    id,
    projects,
  );
  const examples = examplesFor(entries, id);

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
  const id = textEntryId(input);
  const text = M.parseDraftApproval(input, id.split(".")[1]);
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

// The AI's own limit inside one request: under the 45 s SWA proxy limit.
const WRITE_DEADLINE_MS = 25000;

/**
 * Writes a project's CV text with AI and puts it straight on the CV, marked
 * `by: "ai"`. The owner's own text and hidden projects are left alone. The
 * bulk button calls it once per project, one at a time, so it has its own
 * per-instance limit; the daily cap is the durable one. It doesn't rebuild
 * the published CV: the bulk run asks for one update at the end.
 */
async function writeWithAi({ repo, ai, drafter, projects, textLimiter, log }, input, now) {
  if (!textLimiter("cv-auto-text", 1, now.getTime()))
    throw new HttpError(429, "Wait a moment before writing more.");
  if (!ai?.enabled) throw new HttpError(503, "The AI isn't set up. Add CV_AI_API_KEY in Azure.");
  const id = projectId(input);
  const result = await writeProjectText(
    { repo, ai, drafter, projects, log },
    { id, now, deadlineMs: WRITE_DEADLINE_MS },
  );
  if (result.status === "capped") throw new HttpError(429, result.message);
  if (result.status === "failed") throw new HttpError(502, result.message);
  if (result.status === "gone") throw SITE_ITEM_GONE;
  return result;
}

/** Makes AI text the owner's: it stays as it is and the AI won't rewrite it. */
async function confirmText({ repo }, input, now) {
  const id = projectId(input);
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).entries.find((e) => e.id === id);
  if (!existing) throw ENTRY_GONE;
  if (existing.approved?.by !== "ai")
    throw new HttpError(409, "There is no AI text to mark as checked. Refresh and try again.");
  const { by: _by, factsHash: _hash, warnings: _warnings, ...text } = existing.approved;
  const entry = touch(existing, { approved: text }, now);
  await repo.write({ replace: [entry] }, version);
  return { entry };
}

/** Throws the draft away; approved text stays. */
async function discardDraft({ repo }, input, now) {
  const id = textEntryId(input);
  const { docs, version } = await readForWrite(repo, input);
  const existing = split(docs).entries.find((e) => e.id === id);
  if (!existing) throw ENTRY_GONE;
  const entry = touch(existing, { draft: null }, now);
  await repo.write({ replace: [entry] }, version);
  return { entry };
}

const IMPORT_TEXT_MIN = 200;
const IMPORT_TEXT_MAX = 40_000;
// A transactional batch holds 100 operations, the version document included.
const IMPORT_MAX_WRITES = 90;

/**
 * Reads the owner's current CV text into a proposal: contact details taken
 * out here, the rest read by the AI once, every item matched to what the CV
 * store and the site already have. Stores nothing but the day's draft count.
 */
async function importPreview({ repo, sites, ai, importer, limiter, log }, input, now) {
  if (!limiter("cv-draft", 1, now.getTime()))
    throw new HttpError(429, "Wait a moment before importing again.");
  if (typeof input.text !== "string") throw new HttpError(400, "Send the CV's text.");
  const raw = input.text.trim();
  if (raw.length < IMPORT_TEXT_MIN)
    throw new HttpError(400, "That's too little text to be a CV. Fill it in yourself instead.");
  if (raw.length > IMPORT_TEXT_MAX)
    throw new HttpError(400, "That CV is too long to import. Fill it in yourself instead.");
  if (!ai?.enabled) throw new HttpError(503, "The AI isn't set up. Add CV_AI_API_KEY in Azure.");
  const { docs } = await readForWrite(repo, input);
  await reserveDraft(repo, ai, now);

  const { text, lines, links } = splitContacts(raw);
  let result;
  try {
    result = await importer(text);
  } catch (err) {
    logLine(log, "warn", `cv.import failed: ${err.status ?? 500}`);
    throw err;
  }
  const { usage: cost, header, ...proposal } = result;
  logLine(
    log,
    "info",
    `cv.import model=${cost.model} ms=${cost.ms} in=${cost.promptTokens} out=${cost.completionTokens}`,
  );
  const sources = await sites();
  return {
    header: {
      // Without a name the profile can't be saved, and with it the awards,
      // skills and activities the CV gave.
      name: header.name || nameFromFirstLine(raw),
      title: header.title,
      lines: [header.location, ...lines].filter(Boolean).slice(0, 6),
      links: links.slice(0, 6),
    },
    awards: proposal.awards,
    coCurricular: proposal.coCurricular,
    skills: proposal.skills,
    footnotes: proposal.footnotes,
    // The CV's own points, word for word, where the AI dropped some.
    items: matchProposal(restoreBullets(proposal, text), {
      sources,
      entries: split(docs).entries,
    }),
  };
}

const EMPTY_PROFILE = {
  header: { name: "", title: "", lines: [], links: [] },
  awards: [],
  coCurricular: [],
  skills: [],
  footnotes: [],
};

/** The profile with only its empty parts filled from the import, and which were filled. */
function fillProfile(current, imported) {
  const base = current ?? EMPTY_PROFILE;
  const next = {
    header: { ...EMPTY_PROFILE.header, ...base.header },
    awards: base.awards ?? [],
    coCurricular: base.coCurricular ?? [],
    skills: base.skills ?? [],
    references: base.references,
    footnotes: base.footnotes ?? [],
  };
  const filled = [];
  for (const key of ["name", "title"])
    if (!next.header[key] && imported.header[key]) {
      next.header[key] = imported.header[key];
      filled.push(key);
    }
  for (const key of ["lines", "links"])
    if (!next.header[key].length && imported.header[key].length) {
      next.header[key] = imported.header[key];
      filled.push(key);
    }
  for (const key of ["awards", "coCurricular", "skills"])
    if (!next[key].length && imported[key].length) {
      next[key] = imported[key].map((item) => ({ ...item, id: newId() }));
      filled.push(key);
    }
  if (!next.footnotes.length && imported.footnotes.length) {
    next.footnotes = imported.footnotes;
    filled.push("footnotes");
  }
  return { next, filled };
}

/**
 * Adds the ticked import items in one write. Only empty profile parts are
 * filled; matches are worked out again here; the CV's own experience and
 * project points go on as approved text, as written, wherever the entry has
 * no approved text (a draft still waiting is replaced); nothing is deleted.
 */
async function importApply({ repo, sites }, input, now) {
  const parsed = M.parseImportApply(input);
  if (parsed.items.length + 1 > IMPORT_MAX_WRITES)
    throw new HttpError(400, "That's too much to add at once. Untick some items and try again.");
  const [{ docs, version }, sources] = await Promise.all([readForWrite(repo, input), sites()]);
  const { profile, entries } = split(docs);

  const proposal = { education: [], experience: [], projects: [], certifications: [] };
  for (const item of parsed.items) proposal[item.section].push(item);
  const matched = matchProposal(proposal, { sources, entries });

  const create = [];
  const replace = [];
  // Every CV item, new or already there, in the CV's order per section.
  const inCvOrder = { education: [], experience: [], projects: [], certifications: [] };
  let added = 0;
  let kept = 0;
  for (const item of matched) {
    // The CV's own points go on as written: no draft, nothing marked as the
    // AI's. A project needs at least one point to be approved text.
    const own = item.text?.bullets?.length
      ? { roleLine: item.text.roleLine, bullets: item.text.bullets, approvedAt: now.toISOString() }
      : null;
    // A role line with no points can't be approved text; it waits as a draft.
    const roleOnly =
      !own && item.text?.roleLine
        ? { ...item.text, warnings: [], createdAt: now.toISOString() }
        : null;
    const existing = item.match && entries.find((e) => e.id === item.match.entryId);
    // The CV's dates, titles and places win over the site's for the CV, and
    // replace what an earlier import gave.
    const fields = { ...item.fields };
    if (existing) {
      const next = { ...existing, fields, show: true };
      // Her approved text stays; the AI's own text and a draft still
      // waiting are replaced.
      if (own && (!existing.approved || existing.approved.by === "ai")) {
        next.approved = own;
        next.draft = null;
        kept += 1;
      } else if (roleOnly && !existing.approved && !existing.draft) {
        next.draft = roleOnly;
      }
      inCvOrder[item.section].push({ doc: next, existing });
      continue;
    }
    const entry = newEntry(
      item.match
        ? { id: item.match.entryId, section: item.section, source: item.match.source, show: true }
        : {
            id: M.entryIdFor(item.section, `cv-${newId()}`),
            section: item.section,
            source: null,
            show: true,
          },
      now,
    );
    entry.fields = fields;
    entry.approved = own;
    entry.draft = roleOnly;
    inCvOrder[item.section].push({ doc: entry, existing: null });
    if (!item.match) added += 1;
    if (own) kept += 1;
  }
  // What the CV leaves out stays off it: entries are hidden, and site items
  // with none get a hidden entry, so only items added to the site later show
  // up as new. A section the import found nothing in is left as it was.
  for (const [section, list] of Object.entries(inCvOrder)) {
    if (!list.length) continue;
    for (const entry of entries) {
      if (entry.section !== section || entry.show === false) continue;
      if (list.some(({ existing }) => existing?.id === entry.id)) continue;
      replace.push(touch(entry, { show: false }, now));
    }
    const collection = M.SECTION_COLLECTION[section];
    for (const record of sources[collection] ?? []) {
      const id = M.entryIdFor(section, record.$id);
      if (list.some(({ doc }) => doc.id === id) || entries.some((e) => e.id === id)) continue;
      const hidden = newEntry(
        { id, section, source: { collection, id: record.$id }, show: false },
        now,
      );
      create.push({ ...hidden, order: 1_000_000 });
    }
  }
  // The CV's items go above the section's others, in the CV's own order.
  for (const [section, list] of Object.entries(inCvOrder)) {
    if (!list.length) continue;
    const others = entries.filter(
      (e) => e.section === section && !list.some(({ existing }) => existing?.id === e.id),
    );
    const fresh = list.filter(({ existing }) => !existing).map(({ doc }) => doc);
    if (others.length + list.length > M.MAX_SECTION_ENTRIES)
      checkRoom([...entries, ...fresh], section);
    const top = topOrder(others, section);
    list.forEach(({ doc, existing }, i) => {
      const placed = { ...doc, order: top - 10 * (list.length - 1 - i) };
      if (!existing) create.push(placed);
      else if (JSON.stringify(placed) !== JSON.stringify(existing))
        replace.push({ ...placed, updatedAt: now.toISOString() });
    });
  }

  // One batch: these, the profile and the version document. Items kept off
  // the CV count too, so unticking doesn't help here.
  if (create.length + replace.length + 2 > 100)
    throw new HttpError(
      400,
      "Your CV and portfolio together have too many items to import in one go.",
    );

  // A profile needs a name. Without one, from the CV or saved already, the
  // items are still added and the profile waits for the owner to type it.
  const { next, filled: tried } = fillProfile(profile, parsed);
  const filled = next.header.name ? tried : [];
  if (filled.length) {
    const fields = M.parseProfile(next);
    if (profile) replace.push(touch(profile, fields, now));
    else create.push(stamp({ id: M.PROFILE_ID, kind: "profile", ...fields }, now));
  }
  if (create.length || replace.length) await repo.write({ create, replace }, version);
  return { added, kept, profileFilled: filled };
}

// A 3-page CV with subset fonts is well under 200 KB. The cap keeps a runaway
// render from sending megabytes of base64 through the SWA proxy.
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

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

/** A version number from the request: a positive whole number, or 400. */
function versionNumber(input) {
  const n = input.number;
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, "Choose a version.");
  return n;
}

/** Publish now (also "Update it now"): turns automatic updates on. */
async function publish({ repo, sites, render, store, log }, _input, now) {
  return publishCv(
    { repo, sites, render, store, log },
    { trigger: "You published", manual: true, now },
  );
}

/** "Update it now": the live version to the public link, without undoing a rollback. */
async function updatePublic({ repo, sites, render, store, log }, _input, now) {
  return updatePublicCv({ repo, sites, render, store, log }, { now });
}

async function rollback({ repo, store }, input) {
  return rollbackCv({ repo, store }, { version: versionNumber(input) });
}

async function setAutoUpdate({ repo }, input) {
  if (typeof input.on !== "boolean") throw new HttpError(400, "Say on or off.");
  return setAuto({ repo }, { on: input.on });
}

/** A short-lived link to one archived version, for the owner only. */
async function openVersion({ repo, store }, input) {
  const number = versionNumber(input);
  const pointer = (await repo.readOne(PUBLISH_ID))?.doc;
  const entry = pointer?.history.find((h) => h.version === number);
  if (!entry) throw new HttpError(404, "That version doesn't exist.");
  return { url: await store.archiveUrl(entry.file) };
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
  writeWithAi,
  confirmText,
  approveDraft,
  discardDraft,
  importPreview,
  importApply,
  publish,
  rollback,
  setAutoUpdate,
  updatePublic,
  openVersion,
};
