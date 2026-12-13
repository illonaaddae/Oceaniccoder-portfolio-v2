import { describe, expect, it } from "vitest";
import aboutSnapshot from "../aboutSnapshot.json";
import { CERTS } from "../data";
import { EARLIER_SNAPSHOT } from "../earlierLive";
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

  it("lists the personal projects the Projects page shows, citing the projects page", () => {
    const k = buildKnowledge(source());
    const jobSeeker = k.personalProjects.find((p) => p.name === "JobSeeker");
    expect(jobSeeker).toEqual({
      name: "JobSeeker",
      line: expect.stringContaining("tailored letter"),
      year: "2026",
      stack: ["Python", "React", "Claude API"],
      page: "projects",
    });
    expect(k.personalProjects.map((p) => p.name)).toEqual(
      expect.arrayContaining(["Gift Genie", "Kanban"]),
    );
    expect(k.pages.some((p) => p.id === "projects")).toBe(true);
    // Just what the assistant needs: no links or screenshots.
    expect(JSON.stringify(k.personalProjects)).not.toMatch(/https?:/);
  });

  it("personal projects follow the dashboard like the page: drafts, planning and client rows out, new ones in", () => {
    const rows: LiveRow[] = [
      { $id: "69e29c5b0039b45d8a15", kind: "personal", title: "Gift Genie", status: "Planning" },
      { $id: "699307580035a7842c1a", kind: "client", title: "Kanban" },
      {
        $id: "new1",
        kind: "personal",
        title: "New Thing",
        description: "Does a new thing.",
        technologies: ["Go"],
        year: "2027",
        status: "Completed",
      },
      { $id: "new2", kind: "personal", title: "Draft Thing", status: "draft" },
    ];
    const names = buildKnowledge(source({ liveRows: rows })).personalProjects.map((p) => p.name);
    expect(names).toContain("New Thing");
    expect(names).toContain("JobSeeker");
    expect(names).not.toContain("Gift Genie");
    expect(names).not.toContain("Draft Thing");
    expect(names).not.toContain("Kanban");
  });

  it("with no dashboard rows the personal projects are the page's own snapshot", () => {
    const names = buildKnowledge(source({ liveRows: null })).personalProjects.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["JobSeeker", "Gift Genie", "Kanban"]));
  });

  it("personal project lines are third person for the assistant; the site copy keeps its own", () => {
    const k = buildKnowledge(source({ liveRows: null }));
    const v1 = k.personalProjects.find((p) => p.name === "Portfolio v1");
    expect(v1?.line).toBe("Her first portfolio, in plain HTML, CSS and JavaScript.");
    for (const p of k.personalProjects) expect(p.line).not.toMatch(/\b(my|My|I|I'm|me)\b/);
    expect(EARLIER_SNAPSHOT.find((p) => p.name === "Portfolio v1")?.line).toBe(
      "My first portfolio, in plain HTML, CSS and JavaScript.",
    );
  });

  it("a dashboard row written in the first person is told in the third", () => {
    const rows: LiveRow[] = [
      {
        $id: "new1",
        kind: "personal",
        title: "Side Thing",
        description: "My take on a habit tracker, built for my own mornings.",
        status: "Completed",
      },
    ];
    const k = buildKnowledge(source({ liveRows: rows }));
    expect(k.personalProjects.find((p) => p.name === "Side Thing")?.line).toBe(
      "Her take on a habit tracker, built for her own mornings.",
    );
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
