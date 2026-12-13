import { describe, expect, it } from "vitest";
import type { Skill } from "@/types";
import {
  compareSkills,
  groupOf,
  matchesSearch,
  orderGroups,
  siteOrder,
  siteStatus,
} from "./skillView";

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

  it("says whether the site shows a skill, as the site decides it", () => {
    const g = "Frontend Development";
    expect(siteStatus(skill({ name: "Rust", category: g, percentage: 80 })).shown).toBe(true);
    expect(siteStatus(skill({ name: "Rust", category: g, percentage: 10 })).shown).toBe(false);
    expect(siteStatus(skill({ name: "Rust", category: "", percentage: 90 })).shown).toBe(false);
  });

  it("keeps a skill a shipped project uses on the site, and names the project", () => {
    const st = siteStatus(
      skill({ name: "Next.js", category: "Frontend Development", percentage: 0 }),
    );
    expect(st.shown).toBe(true);
    expect(st.usedIn).toContain("West Africa Wander");
  });

  it("sorts shown skills first, then by name", () => {
    const g = "Frontend Development";
    const shown = skill({ name: "Zed", category: g, percentage: 90 });
    const hidden = skill({ name: "Abc", category: g, percentage: 0 });
    expect(compareSkills(shown, hidden, "status")).toBeLessThan(0);
    expect(compareSkills(skill({ name: "B" }), skill({ name: "A" }), "name")).toBeGreaterThan(0);
  });
});
