import { describe, expect, it } from "vitest";
import type { Project } from "../data";
import { buildChapters } from "./CodeCase";

const project = { slug: "x", name: "X", built: [], problem: "", result: "" } as unknown as Project;
const ids = (story: Parameters<typeof buildChapters>[1]) =>
  buildChapters(project, story).map((c) => c.id);

describe("case study chapters", () => {
  it("leaves out every chapter the dashboard left empty", () => {
    expect(ids({ id: "x", features: [], stack: [], challenge: "  " })).toEqual([]);
  });

  it("keeps the chapters that have words, in order", () => {
    expect(
      ids({ id: "x", features: [], stack: ["React"], challenge: "Slow.", lessons: "Ship." }),
    ).toEqual(["problem", "built", "learned"]);
  });
});
