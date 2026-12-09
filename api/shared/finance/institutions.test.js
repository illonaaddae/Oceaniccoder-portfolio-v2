import { describe, expect, it } from "vitest";
import { SEED, REGULATORS, allowList, parseInstitution } from "./institutions.js";
import { KINDS } from "./brief.js";

const https = (u) => new URL(u).protocol === "https:";

describe("the seed of licensed institutions", () => {
  it("has entries from the Bank of Ghana, the SEC Ghana and the Ghana Stock Exchange", () => {
    for (const r of ["BoG", "SEC", "GSE"])
      expect(SEED.filter((s) => s.regulator === r).length).toBeGreaterThan(5);
  });

  it("gives every entry a unique id, a regulator, what it offers, its site, its list and the date", () => {
    expect(new Set(SEED.map((s) => s.id)).size).toBe(SEED.length);
    for (const s of SEED) {
      expect(s.id).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(s.name.trim()).not.toBe("");
      expect(REGULATORS).toContain(s.regulator);
      expect(s.kinds.length).toBeGreaterThan(0);
      for (const k of s.kinds) expect(KINDS).toContain(k);
      expect(https(s.url)).toBe(true);
      expect(https(s.listUrl)).toBe(true);
      expect(s.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("lists each institution once, so removing it takes it off the list", () => {
    const names = SEED.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("includes Treasury bills and the funds behind her DigiSave goals", () => {
    const ids = SEED.map((s) => s.id);
    for (const id of [
      "bog-treasury",
      "sec-petra-securities-limited",
      "sec-plus-income-fund-plc",
      "sec-sentinel-ghana-fixed-income-trust",
    ])
      expect(ids).toContain(id);
  });
});

describe("allowList", () => {
  const at = "2026-12-08T10:00:00.000Z";
  it("is the seed minus what she removed, plus her own", () => {
    const mine = {
      id: "inst1",
      kind: "institution",
      name: "Mine",
      regulator: "BoG",
      kinds: ["fixed_deposit"],
      url: "https://example.org/",
      createdAt: at,
    };
    const removed = { id: "x", kind: "institution-removed", seedId: SEED[0].id };
    const list = allowList([mine, removed]);
    expect(list.some((i) => i.id === SEED[0].id)).toBe(false);
    expect(list).toHaveLength(SEED.length);
    expect(list.at(-1)).toMatchObject({ id: "inst1", own: true, checkedOn: "2026-12-08" });
  });
});

describe("parseInstitution", () => {
  const ok = {
    name: " Mine ",
    regulator: "SEC",
    kinds: ["bond", "bond"],
    url: "https://example.org",
  };
  it("trims, drops repeated kinds and keeps an https site", () => {
    expect(parseInstitution(ok)).toEqual({
      name: "Mine",
      regulator: "SEC",
      kinds: ["bond"],
      url: "https://example.org/",
    });
  });
  it("refuses a site that isn't https or has a login in it", () => {
    for (const url of ["http://example.org", "ftp://x", "https://u:p@example.org", "nope"])
      expect(() => parseInstitution({ ...ok, url })).toThrow();
  });
});
