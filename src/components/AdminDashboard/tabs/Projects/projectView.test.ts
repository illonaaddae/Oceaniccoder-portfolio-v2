import { describe, it, expect } from "vitest";
import { inFilter, isClient } from "./projectView";
import type { Project } from "@/types";

// West Africa Wander's dashboard id, from src/redesign/caseStudies.json.
const WAW = "a3fab6f3fd7bc365ace1";
const row = (fields: Partial<Project>) => ({ $id: "x1", title: "T", ...fields }) as Project;

describe("isClient", () => {
  it("counts a hand-built client case study as client work when its row has no kind", () => {
    expect(isClient(row({ $id: WAW }))).toBe(true);
    expect(inFilter(row({ $id: WAW }), "client")).toBe(true);
    expect(inFilter(row({ $id: WAW }), "personal")).toBe(false);
  });

  it("keeps other rows without a kind personal, as the site does", () => {
    expect(isClient(row({}))).toBe(false);
  });

  it("follows the row's own kind when it has one", () => {
    expect(isClient(row({ kind: "client" }))).toBe(true);
    expect(isClient(row({ $id: WAW, kind: "personal" }))).toBe(false);
  });
});
