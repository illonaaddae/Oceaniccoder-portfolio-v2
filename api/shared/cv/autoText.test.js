// @vitest-environment node
// Made-up projects only.
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createFakePersonalRepo } = require("../personal.js");
const M = require("./model.js");
const T = require("./autoText.js");

const NOW = new Date("2026-12-05T10:00:00Z");
const ID = "entry.projects.p1";
const PROJECT = { $id: "p1", title: "Tide Alerts", description: "Sends tide alerts to fishers." };
const TEXT = { roleLine: "Solo project | Web app", bullets: ["Built tide alerts for fishers."] };

function setup({ docs = [], project = PROJECT, drafter, cap = 30 } = {}) {
  const repo = createFakePersonalRepo(docs);
  let current = project;
  const projects = vi.fn(async (id) =>
    current && id === "p1" ? { project: current, caseStudy: null } : null,
  );
  const draft =
    drafter ??
    vi.fn(async () => ({
      ...TEXT,
      warnings: [],
      usage: { model: "m", ms: 1, attempts: 1, promptTokens: 1, completionTokens: 1 },
    }));
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const deps = { repo, ai: { enabled: true, cap }, drafter: draft, projects, log };
  const run = (opts = {}) =>
    T.writeProjectText(deps, { id: ID, now: NOW, deadlineMs: 50, ...opts });
  const entry = () => repo.docs.get(ID);
  const setProject = (p) => {
    current = p;
  };
  return { repo, deps, draft, run, entry, setProject, log };
}

const mine = {
  id: ID,
  scope: "me",
  kind: "entry",
  section: "projects",
  source: { collection: "projects", id: "p1" },
  show: true,
  order: 0,
  fields: {},
  approved: { roleLine: "Mine", bullets: ["My words."], approvedAt: "2026-01-01T00:00:00.000Z" },
  draft: null,
  sourceNotes: "",
};

describe("writeProjectText", () => {
  it("writes AI text for a site project with no entry, marked as the AI's", async () => {
    const t = setup();
    expect(await t.run()).toMatchObject({ status: "written" });
    expect(t.entry()).toMatchObject({
      section: "projects",
      source: { collection: "projects", id: "p1" },
      show: true,
      approved: { ...TEXT, by: "ai", factsHash: expect.any(String), approvedAt: NOW.toISOString() },
    });
  });

  it("never rewrites text the owner wrote or approved", async () => {
    const t = setup({ docs: [mine] });
    expect(await t.run()).toEqual({ status: "kept" });
    expect(t.draft).not.toHaveBeenCalled();
    expect(t.entry().approved.roleLine).toBe("Mine");
  });

  it("skips the AI, and the daily count, when the facts haven't changed", async () => {
    const t = setup();
    await t.run();
    expect(await t.run()).toEqual({ status: "unchanged" });
    expect(t.draft).toHaveBeenCalledTimes(1);
    expect(t.repo.docs.get(M.USAGE_ID).count).toBe(1);
  });

  it("rewrites its own text when the project's facts change", async () => {
    const t = setup();
    await t.run();
    t.setProject({ ...PROJECT, description: "Sends tide and storm alerts." });
    expect(await t.run()).toMatchObject({ status: "written" });
    expect(t.draft).toHaveBeenCalledTimes(2);
  });

  it("leaves a hidden project alone", async () => {
    const t = setup({ docs: [{ ...mine, show: false, approved: null }] });
    expect(await t.run()).toEqual({ status: "hidden" });
    expect(t.draft).not.toHaveBeenCalled();
  });

  it("stops quietly at the daily cap", async () => {
    const t = setup({ docs: [{ id: M.USAGE_ID, kind: "usage", day: "2026-12-05", count: 30 }] });
    expect(await t.run()).toMatchObject({
      status: "capped",
      message: expect.stringContaining("30"),
    });
    expect(t.draft).not.toHaveBeenCalled();
  });

  it("gives up after the deadline and leaves the entry as it was", async () => {
    const t = setup({ drafter: () => new Promise(() => {}) });
    expect(await t.run({ deadlineMs: 20 })).toMatchObject({ status: "failed" });
    expect(t.entry()).toBeUndefined();
  });

  it("keeps a pending manual draft", async () => {
    const pending = { roleLine: "Draft", bullets: ["Pending."], createdAt: "x" };
    const t = setup({ docs: [{ ...mine, approved: null, draft: pending }] });
    await t.run();
    expect(t.entry()).toMatchObject({ draft: pending, approved: { by: "ai" } });
  });

  it("doesn't change the store version, so an open CV tab isn't refused", async () => {
    const t = setup();
    const before = (await t.repo.read()).version;
    await t.run();
    expect((await t.repo.read()).version).toBe(before);
  });

  it("keeps her text when she approves her own during the AI call", async () => {
    const t = setup();
    t.deps.drafter = vi.fn(async () => {
      t.repo.docs.set(ID, { ...mine });
      return { ...TEXT, warnings: [], usage: { model: "m", ms: 1, attempts: 1 } };
    });
    expect(await t.run()).toEqual({ status: "kept" });
    expect(t.entry().approved.roleLine).toBe("Mine");
  });

  it("leaves a project hidden during the AI call alone", async () => {
    const t = setup({ docs: [{ ...mine, approved: null }] });
    t.deps.drafter = vi.fn(async () => {
      t.repo.docs.set(ID, { ...mine, approved: null, show: false });
      return { ...TEXT, warnings: [], usage: { model: "m", ms: 1, attempts: 1 } };
    });
    expect(await t.run()).toEqual({ status: "hidden" });
    expect(t.entry().approved).toBeNull();
  });

  it("keeps the AI's warnings with its text, so the CV tab can show them", async () => {
    const t = setup();
    t.deps.drafter = vi.fn(async () => ({
      ...TEXT,
      warnings: ["No user numbers were given."],
      usage: { model: "m", ms: 1, attempts: 1 },
    }));
    await t.run();
    expect(t.entry().approved.warnings).toEqual(["No user numbers were given."]);
  });

  it("never uses the AI's own text as a style example, only hers", async () => {
    const other = (n, approved) => ({
      ...mine,
      id: `entry.projects.o${n}`,
      source: { collection: "projects", id: `o${n}` },
      approved,
    });
    const hers = {
      roleLine: "Hers",
      bullets: ["Her words."],
      approvedAt: "2026-01-01T00:00:00.000Z",
    };
    const ai = { ...TEXT, approvedAt: "2026-12-01T00:00:00.000Z", by: "ai", factsHash: "h" };
    const entries = [other(1, hers), other(2, ai)];
    expect(T.examplesFor(entries, ID)).toEqual([hers]);
  });

  it("hashes the same facts the same whatever their key order", () => {
    const a = { kind: "site", title: "T", facts: { description: "D", technologies: ["A", "B"] } };
    const b = { facts: { technologies: ["A", "B"], description: "D" }, title: "T", kind: "site" };
    expect(T.factsHash(a)).toBe(T.factsHash(b));
    expect(T.factsHash(a)).not.toBe(T.factsHash({ ...a, title: "U" }));
  });

  it("counts two AI calls at the same moment as two, and refuses neither", async () => {
    const repo = createFakePersonalRepo([]);
    const ai = { enabled: true, cap: 30 };
    const reserve = () => T.reserveDraft(repo, ai, NOW, { retry: true });
    await Promise.all([reserve(), reserve()]);
    expect(repo.docs.get(M.USAGE_ID).count).toBe(2);
  });

  it("asks the AI nothing for an id the CV can't hold", async () => {
    const t = setup();
    expect(await t.run({ id: "entry.projects.bad id!" })).toEqual({ status: "invalid" });
    expect(t.draft).not.toHaveBeenCalled();
  });

  it("says the deadline passed, and hides any other internal error", async () => {
    const slow = setup({ drafter: () => new Promise(() => {}) });
    expect(await slow.run({ deadlineMs: 20 })).toEqual({
      status: "failed",
      message: "The AI didn't answer in time.",
    });
    const broken = setup({
      drafter: vi.fn(async () => {
        throw new TypeError("Cannot read properties of undefined (reading 'x')");
      }),
    });
    expect(await broken.run()).toEqual({
      status: "failed",
      message: "The AI couldn't write this one. Try again.",
    });
  });

  it("says when the site project is gone, and when the AI is off", async () => {
    const t = setup({ project: null });
    expect(await t.run()).toEqual({ status: "gone" });
    const off = setup();
    off.deps.ai = { enabled: false, cap: 30 };
    expect(await off.run()).toEqual({ status: "off" });
  });
});
