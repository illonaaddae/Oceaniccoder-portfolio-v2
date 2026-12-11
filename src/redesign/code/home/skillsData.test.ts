import { describe, expect, it } from "vitest";
import { groupSkills, MIN_SHOWN, shortCategory, usedIn, type SkillRow } from "./skillsData";

const PROJECTS = [
  { slug: "a", name: "Alpha", stack: ["Next.js", "Postgres", "Appwrite"] },
  { slug: "b", name: "Beta", stack: ["Next.js", "Zod"] },
];

describe("shortCategory", () => {
  it("shortens the long dashboard names", () => {
    expect(shortCategory("Frontend Development")).toBe("Frontend");
    expect(shortCategory("Leadership & Soft Skills")).toBe("Leadership");
  });
  it("keeps names it doesn't know", () => {
    expect(shortCategory("Cloud & DevOps")).toBe("Cloud & DevOps");
  });
});

describe("usedIn", () => {
  it("finds projects whose stack names the skill, ignoring case", () => {
    expect(usedIn("next.js", PROJECTS).map((p) => p.name)).toEqual(["Alpha", "Beta"]);
  });
  it("knows Postgres is PostgreSQL", () => {
    expect(usedIn("PostgreSQL", PROJECTS).map((p) => p.name)).toEqual(["Alpha"]);
  });
  it("returns nothing for a skill no project lists", () => {
    expect(usedIn("Vue.js", PROJECTS)).toEqual([]);
  });
});

describe("groupSkills", () => {
  const rows: SkillRow[] = [
    { name: "React", category: "Frontend Development", percentage: 92, icon: "FaReact" },
    { name: "Angular", category: "Frontend Development", percentage: 19 },
    { name: "HTML5", category: "Frontend Development", percentage: 95 },
    { name: "Next.js", category: "Frontend Development", percentage: 20 },
    { name: "GraphQL", category: "Backend Development", percentage: 0 },
    { name: "Node.js", category: "Backend Development", percentage: 80 },
    { name: "Kubernetes", category: "Cloud & DevOps", percentage: 0 },
    { name: "react", category: "Frontend Development", percentage: 60 },
    { name: "", category: "Frontend Development", percentage: 99 },
    { name: "Orphan", percentage: 99 },
  ];

  const groups = groupSkills(rows, PROJECTS);

  it("keeps categories in the order the dashboard lists them, dropping empty ones", () => {
    expect(groups.map((g) => g.label)).toEqual(["Frontend", "Backend"]);
  });

  it(`shows skills rated ${MIN_SHOWN} or more, strongest first`, () => {
    expect(groups[0].skills.map((s) => s.name)).toEqual(["HTML5", "React", "Next.js"]);
  });

  it("keeps a low-rated skill that a shipped project uses, with the projects", () => {
    const next = groups[0].skills.find((s) => s.name === "Next.js");
    expect(next?.usedIn.map((p) => p.name)).toEqual(["Alpha", "Beta"]);
  });

  it("never shows a skill rated zero that no project uses", () => {
    const all = groups.flatMap((g) => g.skills.map((s) => s.name));
    expect(all).not.toContain("GraphQL");
    expect(all).not.toContain("Kubernetes");
    expect(all).not.toContain("Angular");
  });

  it("drops duplicates and rows without a name or category", () => {
    const all = groups.flatMap((g) => g.skills.map((s) => s.name));
    expect(all.filter((n) => n.toLowerCase() === "react")).toHaveLength(1);
    expect(all).not.toContain("");
    expect(all).not.toContain("Orphan");
  });

  it("carries the icon name through", () => {
    expect(groups[0].skills.find((s) => s.name === "React")?.icon).toBe("FaReact");
  });
});
