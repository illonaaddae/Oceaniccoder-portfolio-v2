import { describe, expect, it } from "vitest";
import aboutSnapshot from "../aboutSnapshot.json";
import { CERTS } from "../data";
import type { LiveRow } from "../projectsLive";
import { buildKnowledge, type KnowledgeSource } from "./knowledge";

const NOW = new Date("2026-12-12T10:00:00Z");

function source(over: Partial<KnowledgeSource> = {}): KnowledgeSource {
  return {
    liveRows: [],
    certs: [],
    skills: [],
    journey: [],
    education: [],
    now: NOW,
    ...over,
  };
}

describe("buildKnowledge", () => {
  it("profile has role, city and AmaliTech, and no family fact", () => {
    const k = buildKnowledge(source());
    expect(k.profile.role).toBe("Software engineer");
    expect(k.profile.city).toBe("Accra");
    expect(k.profile.employer).toBe("AmaliTech");
    expect(k.profile.facts).toContain("3+ years");
    expect(k.profile.facts).not.toContain("Raised by my mother and grandmother");
    expect(k.generatedAt).toBe(NOW.toISOString());
  });

  it("drops the freelance row under either name", () => {
    const k = buildKnowledge(
      source({
        journey: [
          { company: "Freelance & Contract Work", role: "Dev", period: "2020", description: "x" },
          { company: "Client projects", role: "Dev", period: "2021", description: "y" },
          { company: "AmaliTech", role: "Engineer", period: "2026", description: "z" },
        ],
      }),
    );
    expect(k.career.map((c) => c.company)).toEqual(["AmaliTech"]);
  });

  it("case studies keep no timeline or team", () => {
    const k = buildKnowledge(source());
    expect(k.caseStudies.length).toBeGreaterThan(0);
    expect(JSON.stringify(k.caseStudies)).not.toContain("16-week");
    for (const c of k.caseStudies) {
      expect(c).not.toHaveProperty("timeline");
      expect(c).not.toHaveProperty("team");
    }
  });

  it("skills have no percentages and respect MIN_SHOWN", () => {
    const k = buildKnowledge(
      source({
        skills: [
          { name: "Low", category: "Frontend Development", percentage: 10 },
          { name: "Strong", category: "Frontend Development", percentage: 90 },
        ],
      }),
    );
    const names = k.skills.flatMap((s) => s.names);
    expect(names).toContain("Strong");
    expect(names).not.toContain("Low");
    expect(JSON.stringify(k.skills)).not.toContain("percentage");
  });

  it("draft client rows are not listed", () => {
    const rows: LiveRow[] = [
      { $id: "a1", kind: "client", title: "Draft Co", status: "draft" },
      { $id: "a2", kind: "client", title: "Shown Co", status: "Completed" },
    ];
    const k = buildKnowledge(source({ liveRows: rows }));
    const names = k.projects.map((p) => p.name);
    expect(names).not.toContain("Draft Co");
    expect(names).toContain("Shown Co");
  });

  it("every case study and project page resolves", () => {
    const rows: LiveRow[] = [
      { $id: "a2", kind: "client", title: "Shown Co", slug: "shown-co", status: "Completed" },
    ];
    const k = buildKnowledge(source({ liveRows: rows }));
    const ids = new Set(k.pages.map((p) => p.id));
    for (const c of k.caseStudies) expect(ids.has(c.page)).toBe(true);
    for (const p of k.projects) if (p.page) expect(ids.has(p.page)).toBe(true);
    for (const id of [
      "projects",
      "about",
      "blog",
      "book",
      "hello",
      "brief",
      "kind-words",
      "privacy",
    ]) {
      expect(ids.has(id)).toBe(true);
    }
    const waw = k.pages.find((p) => p.id === "case-west-africa-wander");
    expect(waw?.path).toBe("projects/west-africa-wander");
  });

  it("no path starts with /", () => {
    const k = buildKnowledge(source());
    for (const p of k.pages) expect(p.path.startsWith("/")).toBe(false);
  });

  it("fits the budget", () => {
    const k = buildKnowledge(
      source({
        certs: CERTS,
        journey: aboutSnapshot.journey as Record<string, unknown>[],
        education: aboutSnapshot.education as Record<string, unknown>[],
        skills: [{ name: "React", category: "Frontend Development", percentage: 90 }],
      }),
    );
    expect(JSON.stringify(k).length).toBeLessThan(32000);
  });
});
