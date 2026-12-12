import { describe, expect, it } from "vitest";
import { fetchSection, pickSection } from "./build-knowledge.mjs";

const ok = (body) => async () => ({ ok: true, json: async () => body });

describe("fetchSection", () => {
  it("returns the documents on success", async () => {
    expect(await fetchSection("u", ok({ documents: [{ a: 1 }] }))).toEqual([{ a: 1 }]);
  });
  it("returns null on a 500", async () => {
    expect(await fetchSection("u", async () => ({ ok: false, status: 500 }))).toBeNull();
  });
  it("returns null on a network error", async () => {
    expect(
      await fetchSection("u", async () => {
        throw new Error("down");
      }),
    ).toBeNull();
  });
  it("returns null on a timeout", async () => {
    const hang = (_url, { signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("abort"))),
      );
    expect(await fetchSection("u", hang, 20)).toBeNull();
  });
  it("returns null when documents is missing", async () => {
    expect(await fetchSection("u", ok({}))).toBeNull();
  });
  it("returns null for an empty list, so a section falls back instead of being wiped", async () => {
    expect(await fetchSection("u", ok({ documents: [] }))).toBeNull();
  });
});

describe("pickSection", () => {
  it("prefers fresh, then the previous file, then the snapshot", () => {
    expect(pickSection(["f"], ["p"], ["s"])).toEqual(["f"]);
    expect(pickSection(null, ["p"], ["s"])).toEqual(["p"]);
    expect(pickSection(null, undefined, ["s"])).toEqual(["s"]);
  });
});
