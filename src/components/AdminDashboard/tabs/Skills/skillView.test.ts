import { describe, expect, it } from "vitest";
import type { Skill } from "@/types";
import { compareSkills, groupOf, matchesSearch, orderGroups, siteOrder } from "./skillView";

const skill = (over: Partial<Skill>): Skill => ({ $id: "s", name: "S", percentage: 50, ...over });

describe("skillView", () => {
  it("orders groups like the site, unknown ones A to Z after", () => {
    expect(orderGroups(["Zeta", "Backend Development", "Alpha", "Frontend Development"])).toEqual([
      "Frontend Development",
      "Backend Development",
      "Alpha",
      "Zeta",
    ]);
  });

  it("lists skills group by group, strongest first", () => {
    const list = siteOrder([
      skill({ name: "Node", category: "Backend Development", percentage: 70 }),
      skill({ name: "CSS", category: "Frontend Development", percentage: 80 }),
      skill({ name: "HTML", category: "Frontend Development", percentage: 95 }),
    ]);
    expect(list.map((s) => s.name)).toEqual(["HTML", "CSS", "Node"]);
  });

  it("puts a skill with no group under Other, and searches the group", () => {
    expect(groupOf(skill({ category: " " }))).toBe("Other");
    expect(matchesSearch(skill({ name: "Go", category: "Backend Development" }), "backend")).toBe(
      true,
    );
  });

  it("sorts by level, then name", () => {
    expect(
      compareSkills(skill({ percentage: 90 }), skill({ percentage: 20 }), "level"),
    ).toBeGreaterThan(0);
    expect(compareSkills(skill({ name: "B" }), skill({ name: "A" }), "level")).toBeGreaterThan(0);
  });
});
