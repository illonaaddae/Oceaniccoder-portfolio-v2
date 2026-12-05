// @vitest-environment node
// Made-up people and places only.
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createFakePersonalRepo } = require("../personal.js");
const { createFakeCvStore } = require("./store.js");
const P = require("./publish.js");

const NOW = new Date("2026-12-05T10:00:00Z");
const PROFILE = {
  id: "profile",
  kind: "profile",
  header: { name: "Ama Mensah", title: "Software Engineer", lines: [], links: [] },
  awards: [],
  coCurricular: [],
  skills: [],
  references: { mode: "on-request", text: "Available upon request" },
  footnotes: [],
};
const job = (company) => ({ $id: "j1", role: "Engineer", company, period: "2025 – Present" });

function setup({ docs = [PROFILE], companies = ["Brightpath Software"], store } = {}) {
  const repo = createFakePersonalRepo(docs);
  let calls = 0;
  const sites = vi.fn(async () => {
    const company = companies[Math.min(calls, companies.length - 1)];
    calls += 1;
    return { education: [], journey: [job(company)], projects: [], certifications: [] };
  });
  let renders = 0;
  const render = vi.fn(async () => {
    renders += 1;
    return { pdf: Buffer.from(`pdf-${renders}`), pages: 2, warnings: [] };
  });
  const log = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
  const fake = store ?? createFakeCvStore();
  const deps = { repo, sites, render, store: fake, log };
  const pointer = () => repo.docs.get(P.PUBLISH_ID);
  const setCompanies = (list) => {
    companies = list;
    calls = 0;
  };
  return { deps, repo, store: fake, sites, render, log, pointer, setCompanies };
}

const manual = (deps) => P.publishCv(deps, { trigger: "You published", manual: true, now: NOW });
const auto = (deps, trigger = "Approved CV text") => P.autoPublish(deps, { trigger, now: NOW });

describe("contentHash", () => {
  it("is the same for the same CV whenever it is worked out", () => {
    const cv = { header: { name: "A" }, education: [{ org: "X", location: "Y" }] };
    const reordered = { education: [{ location: "Y", org: "X" }], header: { name: "A" } };
    expect(P.contentHash(cv)).toBe(P.contentHash(reordered));
    expect(P.contentHash(cv)).not.toBe(P.contentHash({ ...cv, header: { name: "B" } }));
  });
});

describe("publishCv", () => {
  it("a manual first publish archives v0001, moves the pointer, writes the public file and turns automatic updates on", async () => {
    const t = setup();
    const out = await manual(t.deps);
    expect(out).toMatchObject({ status: "published", version: 1, pages: 2 });
    const file = t.pointer().history[0].file;
    expect(file).toMatch(/^v0001-20261205-[0-9a-f]{6}\.pdf$/);
    expect(t.store.archive.has(file)).toBe(true);
    expect(t.store.latest.version).toBe(1);
    expect(t.pointer()).toMatchObject({
      scope: "me",
      current: 1,
      synced: 1,
      paused: false,
      behind: null,
    });
    expect(t.pointer().history[0]).toMatchObject({
      version: 1,
      file: expect.stringMatching(/^v0001-20261205-/),
      pages: 2,
      trigger: "You published",
      publishedAt: NOW.toISOString(),
    });
  });

  it("automatic rebuilds wait for the first publish", async () => {
    const t = setup();
    expect(await auto(t.deps)).toEqual({ status: "off" });
    expect(t.store.archive.size).toBe(0);
    expect(t.pointer()).toBeUndefined();
    expect(t.render).not.toHaveBeenCalled();
  });

  it("a change the PDF doesn't show makes no new version", async () => {
    const t = setup();
    await manual(t.deps);
    expect(await auto(t.deps)).toEqual({ status: "unchanged", version: 1 });
    expect(t.pointer().history).toHaveLength(1);
    expect(t.render).toHaveBeenCalledTimes(1);
  });

  it("a change the PDF shows makes version 2 with its trigger", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    expect(await auto(t.deps)).toMatchObject({ status: "published", version: 2 });
    expect(t.pointer().history.map((h) => [h.version, h.trigger])).toEqual([
      [2, "Approved CV text"],
      [1, "You published"],
    ]);
    expect(t.store.latest.version).toBe(2);
  });

  it("two rebuilds at once get versions 2 and 3", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs", "Coastal Ltd"]);
    await Promise.all([auto(t.deps, "First"), auto(t.deps, "Second")]);
    expect(t.pointer().history.map((h) => h.version)).toEqual([3, 2, 1]);
    // The losing attempt's copy stays in the private archive, unlisted.
    for (const h of t.pointer().history) expect(t.store.archive.has(h.file)).toBe(true);
    expect(t.pointer()).toMatchObject({ current: 3, synced: 3 });
    expect(t.store.latest.version).toBe(3);
  });

  it("a failed public write leaves it behind and Update fixes it", async () => {
    const t = setup();
    await manual(t.deps);
    t.store.failLatest = true;
    t.setCompanies(["Harbour Labs"]);
    await expect(auto(t.deps)).resolves.toMatchObject({ status: "published", version: 2 });
    expect(t.pointer()).toMatchObject({ current: 2, synced: 1 });
    expect(t.pointer().behind).toMatchObject({ at: NOW.toISOString() });
    t.store.failLatest = false;
    expect(await manual(t.deps)).toEqual({ status: "synced", version: 2 });
    expect(t.store.archive.size).toBe(2);
    expect(t.store.latest.version).toBe(2);
    expect(t.pointer()).toMatchObject({ current: 2, synced: 2, behind: null });
  });

  it("an empty CV is refused by hand and skipped automatically", async () => {
    const t = setup({ docs: [] });
    t.sites.mockResolvedValue({ education: [], journey: [], projects: [], certifications: [] });
    await expect(manual(t.deps)).rejects.toMatchObject({ status: 422 });
    const p = setup();
    await manual(p.deps);
    p.repo.docs.delete("profile");
    p.sites.mockResolvedValue({ education: [], journey: [], projects: [], certifications: [] });
    expect(await auto(p.deps)).toEqual({ status: "empty" });
  });
});

describe("autoPublish", () => {
  it("never throws: a failed render is logged and marks the CV behind", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    t.render.mockRejectedValueOnce(new Error("font missing"));
    await expect(auto(t.deps)).resolves.toEqual({ status: "failed" });
    expect(t.log.error).toHaveBeenCalled();
    expect(t.pointer().behind).toEqual({
      at: NOW.toISOString(),
      message: "Couldn't update the public CV.",
    });
  });
});

describe("rollbackCv and setAutoUpdate", () => {
  it("rollback pauses automatic updates", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    await auto(t.deps);
    expect(await P.rollbackCv(t.deps, { version: 1, now: NOW })).toEqual({ version: 1 });
    expect(t.store.latest).toEqual({ pdf: Buffer.from("pdf-1"), version: 1 });
    expect(t.pointer()).toMatchObject({ current: 1, synced: 1, paused: true });
    expect(t.pointer().history).toHaveLength(2);

    t.setCompanies(["Coastal Ltd"]);
    expect(await auto(t.deps)).toEqual({ status: "paused" });
    expect(await P.setAutoUpdate(t.deps, { on: true })).toEqual({ paused: false });
    expect(await auto(t.deps)).toMatchObject({ status: "published", version: 3 });
  });

  it("refuses a version that is live or missing, and pausing before a publish", async () => {
    const t = setup();
    await expect(P.setAutoUpdate(t.deps, { on: false })).rejects.toMatchObject({ status: 409 });
    await manual(t.deps);
    await expect(P.rollbackCv(t.deps, { version: 1, now: NOW })).rejects.toMatchObject({
      status: 400,
      message: "That version is already live.",
    });
    await expect(P.rollbackCv(t.deps, { version: 9, now: NOW })).rejects.toMatchObject({
      status: 404,
    });
    expect(await P.setAutoUpdate(t.deps, { on: false })).toEqual({ paused: true });
  });
});

describe("publishSummary", () => {
  it("is null before a publish and lists versions after", async () => {
    const t = setup();
    expect(P.publishSummary(null, t.store)).toBeNull();
    await manual(t.deps);
    expect(P.publishSummary(t.pointer(), t.store)).toMatchObject({
      current: 1,
      synced: 1,
      paused: false,
      behind: null,
      latestUrl: t.store.latestUrl,
      versions: [{ version: 1 }],
    });
  });
});

describe("review fixes", () => {
  it("a pointer write between archiving and the swap doesn't block later publishes", async () => {
    const t = setup();
    await manual(t.deps);
    const put = t.store.putArchive.bind(t.store);
    let once = true;
    t.store.putArchive = async (name, pdf) => {
      await put(name, pdf);
      if (once) {
        once = false;
        await P.setAutoUpdate(t.deps, { on: true });
      }
    };
    t.setCompanies(["Harbour Labs"]);
    expect(await auto(t.deps)).toMatchObject({ status: "published", version: 2 });
    t.setCompanies(["Tidewater Co"]);
    expect(await manual(t.deps)).toMatchObject({ status: "published", version: 3 });
    expect(t.pointer()).toMatchObject({ current: 3, synced: 3, behind: null });
  });

  it("a rollback landing during a rebuild's public write is not silently undone", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    await auto(t.deps);
    const put = t.store.putLatest.bind(t.store);
    let rolled = false;
    t.store.putLatest = async (pdf, version) => {
      if (version === 3 && !rolled) {
        rolled = true;
        await P.rollbackCv(t.deps, { version: 1 });
      }
      await put(pdf, version);
    };
    t.setCompanies(["Tidewater Co"]);
    await auto(t.deps);
    const p = t.pointer();
    expect(p).toMatchObject({ current: 1, paused: true });
    // Either the public file is v1, or the pointer knows it isn't.
    expect(p.synced).toBe(t.store.latest.version);
    expect(await P.updatePublic(t.deps, { now: NOW })).toMatchObject({ status: "synced" });
    expect(t.store.latest.version).toBe(1);
    expect(t.pointer()).toMatchObject({ current: 1, synced: 1, paused: true, behind: null });
  });

  it("a rollback whose public write fails says so, and Update puts that version out", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    await auto(t.deps);
    t.store.failLatest = true;
    await expect(P.rollbackCv(t.deps, { version: 1 })).rejects.toThrow();
    expect(t.pointer()).toMatchObject({ current: 1, synced: 2, paused: true });
    t.store.failLatest = false;
    await P.updatePublic(t.deps, { now: NOW });
    expect(t.store.latest.version).toBe(1);
    expect(t.pointer()).toMatchObject({ current: 1, synced: 1, paused: true, behind: null });
  });

  it("an automatic rebuild that takes too long marks the CV behind and returns", async () => {
    const t = setup();
    await manual(t.deps);
    t.deps.render = () => new Promise(() => {});
    t.setCompanies(["Harbour Labs"]);
    const out = await P.autoPublish(t.deps, { trigger: "Edited an item", now: NOW, timeoutMs: 20 });
    expect(out).toEqual({ status: "failed" });
    expect(t.pointer().behind).toBeTruthy();
  });

  it("doesn't wait long on marking the CV behind when the store is stuck too", async () => {
    const t = setup();
    await manual(t.deps);
    t.deps.render = () => new Promise(() => {});
    t.repo.swap = () => new Promise(() => {});
    t.setCompanies(["Harbour Labs"]);
    const out = await P.autoPublish(t.deps, {
      trigger: "Edited an item",
      now: NOW,
      timeoutMs: 20,
      behindTimeoutMs: 20,
    });
    expect(out).toEqual({ status: "failed" });
  });

  it("pausing retries when a publish wrote the pointer meanwhile", async () => {
    const t = setup();
    await manual(t.deps);
    const swap = t.repo.swap.bind(t.repo);
    let raced = false;
    t.repo.swap = async (doc, etag) => {
      if (!raced) {
        raced = true;
        const fresh = await t.repo.readOne(P.PUBLISH_ID);
        await swap({ ...fresh.doc, behind: null }, fresh.etag);
      }
      return swap(doc, etag);
    };
    expect(await P.setAutoUpdate(t.deps, { on: false })).toEqual({ paused: true });
    expect(t.pointer().paused).toBe(true);
  });

  it("a failed public write doesn't tag the shared conflict error", async () => {
    const { STALE } = require("../personal.js");
    const t = setup();
    t.store.putLatest = async () => {
      throw STALE;
    };
    expect(await manual(t.deps)).toMatchObject({ status: "published", version: 1, behind: true });
    expect(STALE.published).toBeUndefined();
  });

  it("Update clears a behind flag when nothing changed", async () => {
    const t = setup();
    await manual(t.deps);
    const { doc, etag } = await t.repo.readOne(P.PUBLISH_ID);
    await t.repo.swap(
      { ...doc, behind: { at: "x", message: "Couldn't update the public CV." } },
      etag,
    );
    expect(await P.updatePublic(t.deps, { now: NOW })).toMatchObject({ status: "unchanged" });
    expect(t.pointer().behind).toBeNull();
  });

  it("a manual publish turns automatic updates back on even when nothing changed", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    await auto(t.deps);
    await P.rollbackCv(t.deps, { version: 1 });
    t.setCompanies(["Brightpath Software"]);
    expect(await manual(t.deps)).toMatchObject({ status: "unchanged", version: 1 });
    expect(t.pointer().paused).toBe(false);
  });
});

describe("refreshAfterSiteChange", () => {
  const TEXT = { roleLine: "Solo project | Web app", bullets: ["Built tide alerts."] };
  function hook(t, { projects } = {}) {
    const drafter = vi.fn(async () => ({
      ...TEXT,
      warnings: [],
      usage: { model: "m", ms: 1, attempts: 1, promptTokens: 1, completionTokens: 1 },
    }));
    const deps = {
      ...t.deps,
      ai: { enabled: true, cap: 30 },
      drafter,
      projects:
        projects ?? vi.fn(async () => ({ project: { $id: "p1", title: "Tide" }, caseStudy: null })),
    };
    return { deps, drafter };
  }

  it("writes the saved project's CV text first, then rebuilds", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    const { deps, drafter } = hook(t);
    await P.refreshAfterSiteChange("Edited a project", t.log, { projectId: "p1" }, deps);
    expect(t.repo.docs.get("entry.projects.p1").approved).toMatchObject({ ...TEXT, by: "ai" });
    expect(t.pointer().history[0]).toMatchObject({ version: 2, trigger: "Edited a project" });
    const lastRender = t.render.mock.invocationCallOrder.at(-1);
    expect(drafter.mock.invocationCallOrder[0]).toBeLessThan(lastRender);
  });

  it("still rebuilds when the text can't be written", async () => {
    const t = setup();
    await manual(t.deps);
    t.setCompanies(["Harbour Labs"]);
    const projects = vi.fn(async () => {
      throw new Error("Cosmos down");
    });
    const { deps } = hook(t, { projects });
    const out = await P.refreshAfterSiteChange(
      "Edited a project",
      t.log,
      { projectId: "p1" },
      deps,
    );
    expect(out).toMatchObject({ status: "published", version: 2 });
    expect(t.log.error).toHaveBeenCalledWith("cv.autoText failed", "Cosmos down");
  });

  it("bounds the whole text step, not just the AI call, and still rebuilds", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      await manual(t.deps);
      t.setCompanies(["Harbour Labs"]);
      const projects = vi.fn(() => new Promise(() => {}));
      const { deps } = hook(t, { projects });
      const done = P.refreshAfterSiteChange("Edited a project", t.log, { projectId: "p1" }, deps);
      await vi.advanceTimersByTimeAsync(P.AUTO_TEXT_DEADLINE_MS);
      expect(await done).toMatchObject({ status: "published", version: 2 });
      expect(t.log.error).toHaveBeenCalledWith(
        "cv.autoText failed",
        "The AI didn't answer in time.",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks the AI nothing without a project", async () => {
    const t = setup();
    await manual(t.deps);
    const { deps, drafter } = hook(t);
    await P.refreshAfterSiteChange("Edited a job", t.log, {}, deps);
    expect(drafter).not.toHaveBeenCalled();
  });
});
