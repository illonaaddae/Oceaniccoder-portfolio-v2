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
    expect(t.store.archive.has("v0001-20261205.pdf")).toBe(true);
    expect(t.store.latest.version).toBe(1);
    expect(t.pointer()).toMatchObject({ current: 1, synced: 1, paused: false, behind: null });
    expect(t.pointer().history[0]).toMatchObject({
      version: 1,
      file: "v0001-20261205.pdf",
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
    expect(t.store.archive.size).toBe(3);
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
