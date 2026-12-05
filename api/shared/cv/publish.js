/* global module, require, setTimeout */
// Publishing the CV: builds the PDF from the store and the site, keeps every
// version in the private archive, and puts the live one at the public link.
//
// The pointer document (`cv-publish`) holds the live version, what the public
// file shows, whether automatic updates are paused, and the history. It is
// written on its own etag, like the AI usage counter, so a publish never makes
// the owner's open CV tab stale; and the history lives inside it, so a new
// version and its history entry land in one write.
//
// Order of a publish: archive (create only), pointer, public file, synced.
// Any step can fail and leave a state that the next publish repairs.

const crypto = require("crypto");
const { HttpError } = require("../http");
const { STALE } = require("../personal");
const M = require("./model");
const { resolveCv } = require("./resolve");
const { archiveName, ArchiveExists } = require("./store");

const PUBLISH_ID = "cv-publish";
// Bump when the renderer changes how the same CV looks, so the next change
// isn't skipped as "already published".
const RENDER_REV = 1;
const HISTORY_MAX = 500;
const BEHIND_MESSAGE = "Couldn't update the public CV.";

const CV_LISTS = [
  "education",
  "awards",
  "experience",
  "projects",
  "certifications",
  "coCurricular",
  "skills",
];

function split(docs) {
  return {
    profile: docs.find((d) => d.kind === "profile" && d.id === M.PROFILE_ID) ?? null,
    entries: docs.filter((d) => d.kind === "entry"),
  };
}

function hasContent(cv) {
  return Boolean(cv.header.name.trim()) || CV_LISTS.some((list) => cv[list].length > 0);
}

/** JSON with object keys sorted, so the same CV always gives the same text. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(",")}}`;
  return JSON.stringify(value ?? null);
}

/**
 * What the PDF shows, as a hash. The PDF's own bytes carry its creation time,
 * so they differ on every render; the resolved CV doesn't.
 */
function contentHash(cv) {
  return crypto
    .createHash("sha256")
    .update(`${RENDER_REV}:${stable(cv)}`)
    .digest("hex");
}

const fileOf = (pointer, version) => pointer.history.find((h) => h.version === version)?.file;

async function markSynced(repo, version) {
  const fresh = await repo.readOne(PUBLISH_ID);
  // A newer publish has moved on; its own step marks it.
  if (!fresh || fresh.doc.current !== version) return;
  await repo.swap({ ...fresh.doc, synced: version, behind: null }, fresh.etag);
}

async function markBehind(repo, now) {
  const fresh = await repo.readOne(PUBLISH_ID);
  if (!fresh) return;
  await repo.swap(
    { ...fresh.doc, behind: { at: now.toISOString(), message: BEHIND_MESSAGE } },
    fresh.etag,
  );
}

async function attempt({ repo, sites, render, store }, { trigger, manual, now }) {
  const p = await repo.readOne(PUBLISH_ID);
  if (!manual) {
    if (!p) return { status: "off" };
    if (p.doc.paused) return { status: "paused" };
  }
  const [{ docs }, sources] = await Promise.all([repo.read(), sites()]);
  const { cv } = resolveCv(split(docs), sources);
  if (!hasContent(cv)) {
    if (manual)
      throw new HttpError(422, "There is nothing to put on the CV yet. Add your profile first.");
    return { status: "empty" };
  }
  const hash = contentHash(cv);

  if (p && p.doc.hash === hash) {
    const { current } = p.doc;
    if (p.doc.synced === current) return { status: "unchanged", version: current };
    // Live already, but the public file never caught up: copy it across.
    await store.putLatest(await store.readArchive(fileOf(p.doc, current)), current);
    await markSynced(repo, current);
    return { status: "synced", version: current };
  }

  const { pdf, pages, warnings } = await render(cv, { creationDate: now });
  // After a rollback the live version isn't the newest, so count from the top.
  const version = Math.max(0, ...(p?.doc.history ?? []).map((h) => h.version)) + 1;
  const file = archiveName(version, now);
  await store.ensure();
  try {
    await store.putArchive(file, pdf);
  } catch (err) {
    // Another publish took this number; the retry reads the new pointer.
    if (err instanceof ArchiveExists) throw STALE;
    throw err;
  }
  const entry = {
    version,
    file,
    pages,
    bytes: pdf.length,
    hash,
    trigger,
    publishedAt: now.toISOString(),
  };
  const pointer = {
    id: PUBLISH_ID,
    kind: "publish",
    current: version,
    synced: p?.doc.synced ?? 0,
    hash,
    paused: manual ? false : Boolean(p?.doc.paused),
    behind: null,
    history: [entry, ...(p?.doc.history ?? [])].slice(0, HISTORY_MAX),
  };
  await repo.swap(pointer, p?.etag ?? null);
  try {
    // Only the newest version goes out: a slower, older publish stops here.
    const latest = await repo.readOne(PUBLISH_ID);
    if (latest?.doc.current !== version) return { status: "published", version, pages, warnings };
    await store.putLatest(pdf, version);
  } catch (err) {
    await markBehind(repo, now);
    throw Object.assign(err, {
      published: { status: "published", version, pages, warnings, behind: true },
    });
  }
  await markSynced(repo, version);
  return { status: "published", version, pages, warnings };
}

const RETRIES = 3;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Builds and publishes the CV if it changed. `manual` is the owner's own
 * Publish (or "Update it now"): it runs before the first publish and while
 * paused, turns automatic updates on, and refuses an empty CV with 422.
 * Losing to a publish running at the same time (its archive name or the
 * pointer) waits a moment and reads again, a few times.
 */
async function publishCv(deps, { trigger, manual = false, now }) {
  for (let tries = 0; ; tries += 1) {
    try {
      return await attempt(deps, { trigger, manual, now });
    } catch (err) {
      if (err === STALE && tries < RETRIES - 1) {
        await pause(50 * (tries + 1));
        continue;
      }
      if (err?.published) return err.published;
      throw err;
    }
  }
}

/** A rebuild after a save: never throws, so the save it follows still succeeds. */
async function autoPublish(deps, { trigger, now }) {
  try {
    return await publishCv(deps, { trigger, manual: false, now });
  } catch (err) {
    deps.log?.error?.("cv.publish failed", err?.message ?? String(err));
    try {
      await markBehind(deps.repo, now);
    } catch {
      // The log line above is all that is left.
    }
    return { status: "failed" };
  }
}

async function pointerOrRefuse(repo) {
  const p = await repo.readOne(PUBLISH_ID);
  if (!p) throw new HttpError(409, "Publish your CV first.");
  return p;
}

/**
 * Puts an archived version back at the public link and pauses automatic
 * updates, so the next edit doesn't undo it. History is not rewritten.
 */
async function rollbackCv({ repo, store }, { version }) {
  const p = await pointerOrRefuse(repo);
  const entry = p.doc.history.find((h) => h.version === version);
  if (!entry) throw new HttpError(404, "That version doesn't exist.");
  if (version === p.doc.current) throw new HttpError(400, "That version is already live.");
  await store.putLatest(await store.readArchive(entry.file), version);
  await repo.swap(
    { ...p.doc, current: version, synced: version, hash: entry.hash, paused: true, behind: null },
    p.etag,
  );
  return { version };
}

async function setAutoUpdate({ repo }, { on }) {
  const p = await pointerOrRefuse(repo);
  await repo.swap({ ...p.doc, paused: !on }, p.etag);
  return { paused: !on };
}

/** What `load` shows of publishing, or null before the first publish. */
function publishSummary(pointer, store) {
  if (!pointer) return null;
  return {
    current: pointer.current,
    synced: pointer.synced,
    paused: Boolean(pointer.paused),
    behind: pointer.behind ?? null,
    latestUrl: store.latestUrl,
    versions: pointer.history,
  };
}

let siteDeps;
/**
 * The /api/manage hook: a project, job, degree or certificate changed, so
 * rebuild the public CV if publishing is on. Wired on first use (pdfkit and
 * the Blob client load only then). Never throws: the site save stands.
 */
async function refreshAfterSiteChange(trigger, log) {
  try {
    if (!siteDeps) {
      const { createCosmosCvRepo, createSiteReader } = require("./repo");
      const { renderCv } = require("./render");
      const { createBlobCvStore } = require("./store");
      siteDeps = {
        repo: createCosmosCvRepo(),
        sites: createSiteReader(),
        render: renderCv,
        store: createBlobCvStore(),
      };
    }
    return await autoPublish({ ...siteDeps, log }, { trigger, now: new Date() });
  } catch (err) {
    log?.error?.("cv.publish failed", err?.message ?? String(err));
    return { status: "failed" };
  }
}

module.exports = {
  PUBLISH_ID,
  CV_LISTS,
  split,
  hasContent,
  contentHash,
  publishCv,
  autoPublish,
  rollbackCv,
  setAutoUpdate,
  publishSummary,
  refreshAfterSiteChange,
};
