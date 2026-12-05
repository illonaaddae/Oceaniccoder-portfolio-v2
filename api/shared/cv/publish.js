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
const { STALE, SCOPE } = require("../personal");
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

/** Retries a read-then-swap of the pointer when another write got there first. */
async function withPointer(repo, change) {
  for (let tries = 0; ; tries += 1) {
    const fresh = await repo.readOne(PUBLISH_ID);
    if (!fresh) return;
    const next = change(fresh.doc);
    if (!next) return;
    try {
      return await repo.swap(next, fresh.etag);
    } catch (err) {
      if (err !== STALE || tries >= RETRIES - 1) throw err;
    }
  }
}

/**
 * Records which version the public file now holds. `synced` always means
 * that, so when it isn't `current` the tab shows the CV is behind.
 */
async function recordSynced(repo, version) {
  await withPointer(repo, (doc) => ({
    ...doc,
    synced: version,
    behind: version === doc.current ? null : doc.behind,
  }));
}

async function markBehind(repo, now) {
  await withPointer(repo, (doc) => ({
    ...doc,
    behind: { at: now.toISOString(), message: BEHIND_MESSAGE },
  }));
}

/** Clears a stale "behind" and, for the owner's own Publish, unpauses. */
async function settle(repo, { manual }) {
  await withPointer(repo, (doc) =>
    doc.behind || (manual && doc.paused)
      ? { ...doc, behind: null, paused: manual ? false : doc.paused }
      : null,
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
    if (p.doc.synced !== current) {
      // Live already, but the public file never caught up: copy it across.
      await store.putLatest(await store.readArchive(fileOf(p.doc, current)), current);
      await recordSynced(repo, current);
    }
    await settle(repo, { manual });
    return { status: p.doc.synced === current ? "unchanged" : "synced", version: current };
  }

  const { pdf, pages, warnings } = await render(cv, { creationDate: now });
  // After a rollback the live version isn't the newest, so count from the top.
  const version = Math.max(0, ...(p?.doc.history ?? []).map((h) => h.version)) + 1;
  const file = archiveName(version, now, crypto.randomBytes(3).toString("hex"));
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
    scope: SCOPE,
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
    // A rollback may have landed meanwhile: record what the file holds, not
    // what was meant, so a mismatch shows as behind.
    await recordSynced(repo, version);
  } catch (err) {
    await markBehind(repo, now);
    // A new object: `err` may be a shared one (STALE) that must stay as it is.
    throw Object.assign(new Error(err?.message ?? String(err), { cause: err }), {
      published: { status: "published", version, pages, warnings, behind: true },
    });
  }
  return { status: "published", version, pages, warnings };
}

const RETRIES = 3;
const AUTO_TIMEOUT_MS = 20000;
const BEHIND_TIMEOUT_MS = 5000;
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

/**
 * A rebuild after a save: never throws, so the save it follows still
 * succeeds, and gives up after `timeoutMs` so the save answers well inside
 * the 45 s proxy limit. The rebuild may still finish after that.
 */
async function autoPublish(
  deps,
  { trigger, now, timeoutMs = AUTO_TIMEOUT_MS, behindTimeoutMs = BEHIND_TIMEOUT_MS },
) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The rebuild took too long.")), timeoutMs);
  });
  try {
    return await Promise.race([publishCv(deps, { trigger, manual: false, now }), timeout]);
  } catch (err) {
    deps.log?.error?.("cv.publish failed", err?.message ?? String(err));
    // Bounded too: if the store is what's stuck, the save still answers.
    let wait;
    try {
      await Promise.race([
        markBehind(deps.repo, now),
        new Promise((resolve) => {
          wait = setTimeout(resolve, behindTimeoutMs);
        }),
      ]);
    } catch {
      // The log line above is all that is left.
    } finally {
      clearTimeout(wait);
    }
    return { status: "failed" };
  } finally {
    clearTimeout(timer);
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
  let entry;
  await withPointer(repo, (doc) => {
    entry = doc.history.find((h) => h.version === version);
    if (!entry) throw new HttpError(404, "That version doesn't exist.");
    if (version === doc.current) throw new HttpError(400, "That version is already live.");
    // The pointer moves first, so a rebuild running now sees it isn't newest.
    return { ...doc, current: version, hash: entry.hash, paused: true, behind: null };
  });
  if (!entry) await pointerOrRefuse(repo);
  try {
    await store.putLatest(await store.readArchive(entry.file), version);
  } catch {
    await markBehind(repo, new Date()).catch(() => {});
    throw new HttpError(
      502,
      `Rolled back to version ${version}, but the public link couldn't be updated. Try Update it now.`,
    );
  }
  await recordSynced(repo, version);
  return { version };
}

/**
 * "Update it now": puts the live version at the public link. While paused it
 * only does that, so a rollback stays; otherwise it publishes any change too.
 */
async function updatePublic(deps, { now }) {
  const p = await pointerOrRefuse(deps.repo);
  const { current, synced, paused } = p.doc;
  if (synced !== current) {
    await deps.store.putLatest(await deps.store.readArchive(fileOf(p.doc, current)), current);
    await recordSynced(deps.repo, current);
    return { status: "synced", version: current };
  }
  if (paused) {
    await settle(deps.repo, { manual: false });
    return { status: "unchanged", version: current };
  }
  return publishCv(deps, { trigger: "You published", manual: true, now });
}

async function setAutoUpdate({ repo }, { on }) {
  await pointerOrRefuse(repo);
  await withPointer(repo, (doc) => ({ ...doc, paused: !on }));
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

// How long a site save waits for the AI's project text: with the 20 s rebuild
// and the 5 s "behind" write, it stays under the 45 s SWA proxy limit.
const AUTO_TEXT_DEADLINE_MS = 12000;

let siteDeps;
function defaultSiteDeps() {
  if (!siteDeps) {
    const { createCosmosCvRepo, createSiteReader, createProjectReader } = require("./repo");
    const { renderCv } = require("./render");
    const { createBlobCvStore } = require("./store");
    const { aiConfig, createDrafter } = require("./draft");
    const ai = aiConfig();
    siteDeps = {
      repo: createCosmosCvRepo(),
      sites: createSiteReader(),
      render: renderCv,
      store: createBlobCvStore(),
      ai,
      drafter: ai.enabled ? createDrafter({ config: ai, fetch }) : null,
      projects: createProjectReader(),
    };
  }
  return siteDeps;
}

/**
 * The /api/manage hook: a project, job, degree or certificate changed. For a
 * saved project (`projectId`), the AI first writes its CV text; then the
 * public CV is rebuilt if publishing is on. Wired on first use (pdfkit and
 * the Blob client load only then). Never throws: the site save stands.
 */
async function refreshAfterSiteChange(trigger, log, { projectId } = {}, deps) {
  let wired;
  try {
    wired = deps ?? defaultSiteDeps();
  } catch (err) {
    log?.error?.("cv.publish failed", err?.message ?? String(err));
    return { status: "failed" };
  }
  const { repo, sites, render, store, ai, drafter, projects } = wired;
  if (projectId) {
    try {
      const { writeProjectText, withDeadline } = require("./autoText");
      // The whole step, reads and writes too, not only the AI call: Cosmos
      // throttling must not push the save past the 45 s proxy limit. A write
      // that lands after this gives up still checks for her text first.
      const result = await withDeadline(
        writeProjectText(
          { repo, ai, drafter, projects, log },
          { id: `entry.projects.${projectId}`, now: new Date(), deadlineMs: AUTO_TEXT_DEADLINE_MS },
        ),
        AUTO_TEXT_DEADLINE_MS,
      );
      if (["failed", "capped", "invalid"].includes(result.status))
        log?.warn?.(`cv.autoText ${result.status}`, result.message ?? projectId);
    } catch (err) {
      log?.error?.("cv.autoText failed", err?.message ?? String(err));
    }
  }
  try {
    return await autoPublish({ repo, sites, render, store, log }, { trigger, now: new Date() });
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
  updatePublic,
  publishSummary,
  refreshAfterSiteChange,
  AUTO_TEXT_DEADLINE_MS,
};
