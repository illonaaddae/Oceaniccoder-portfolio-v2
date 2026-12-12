import { describe, expect, it } from "vitest";
import { fetchSection, fillMissing, pickSection } from "./build-knowledge.mjs";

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

describe("fillMissing", () => {
  const built = { projects: ["s1"], personalProjects: ["s2"], skills: ["s3"] };
  const sections = [
    ["projects", ["projects", "personalProjects"], null],
    ["skills", ["skills"], [{}]],
  ];

  it("names the source each section really came from, key by key", () => {
    const previous = { projects: ["p1"] }; // an older file, before personalProjects
    const { out, warnings } = fillMissing(built, previous, sections);
    expect(out).toEqual({ projects: ["p1"], personalProjects: ["s2"], skills: ["s3"] });
    expect(warnings).toEqual([
      "chat knowledge: projects not fetched; projects from the previous file, personalProjects from the repo snapshot",
    ]);
  });

  it("says previous file only when every key came from it", () => {
    const previous = { projects: ["p1"], personalProjects: ["p2"] };
    const { out, warnings } = fillMissing(built, previous, sections);
    expect(out.personalProjects).toEqual(["p2"]);
    expect(warnings).toEqual([
      "chat knowledge: projects not fetched; projects, personalProjects from the previous file",
    ]);
  });

  it("says repo snapshot when there is no previous file", () => {
    const { out, warnings } = fillMissing(built, undefined, sections);
    expect(out).toEqual(built);
    expect(warnings).toEqual([
      "chat knowledge: projects not fetched; projects, personalProjects from the repo snapshot",
    ]);
  });

  it("fetched sections keep the fresh build and warn nothing", () => {
    const { out, warnings } = fillMissing(built, { skills: ["old"] }, [sections[1]]);
    expect(out.skills).toEqual(["s3"]);
    expect(warnings).toEqual([]);
  });
});
