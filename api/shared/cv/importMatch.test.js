// @vitest-environment node
// Made-up places only.
import { describe, it, expect } from "vitest";

const { matchProposal, normKey } = await import("./importMatch.js");

const EMPTY = { education: [], experience: [], projects: [], certifications: [] };
const proposal = (sections) => ({ ...EMPTY, ...sections });
const SOURCES = {
  education: [
    { $id: "e1", institution: "Accra Tech", degree: "HND", field: "Computer Science" },
    { $id: "e2", institution: "Accra Tech", degree: "BTech", field: "Computer Science" },
  ],
  journey: [
    { $id: "j1", company: "Harbour Labs", role: "Intern" },
    { $id: "j2", company: "Harbour Labs", role: "Engineer" },
  ],
  projects: [{ $id: "p1", title: "Clinic Scheduler" }],
  certifications: [{ $id: "c1", title: "Cloud Basics" }],
};

describe("normKey", () => {
  it("ignores case, spaces and punctuation", () => {
    expect(normKey("  Clinic-Scheduler! ")).toBe(normKey("clinic scheduler"));
  });
});

describe("matchProposal", () => {
  it("matches site records by institution, company and title", () => {
    const out = matchProposal(
      proposal({
        experience: [{ fields: { org: "harbour labs", title: "Engineer" }, text: null }],
        projects: [{ fields: { title: "Clinic Scheduler" }, text: null }],
        certifications: [{ fields: { title: "cloud basics" }, text: null }],
      }),
      { sources: SOURCES, entries: [] },
    );
    expect(out.map((i) => [i.key, i.match])).toEqual([
      [
        "experience:0",
        {
          entryId: "entry.experience.j2",
          label: "Harbour Labs",
          source: { collection: "journey", id: "j2" },
        },
      ],
      [
        "projects:0",
        {
          entryId: "entry.projects.p1",
          label: "Clinic Scheduler",
          source: { collection: "projects", id: "p1" },
        },
      ],
      [
        "certifications:0",
        {
          entryId: "entry.certifications.c1",
          label: "Cloud Basics",
          source: { collection: "certifications", id: "c1" },
        },
      ],
    ]);
  });

  it("matches two degrees at one school to two records", () => {
    const out = matchProposal(
      proposal({
        education: [
          { fields: { org: "Accra Tech", subtitle: "BTech in Computer Science" }, text: null },
          { fields: { org: "Accra Tech", subtitle: "HND in Computer Science" }, text: null },
        ],
      }),
      { sources: SOURCES, entries: [] },
    );
    expect(out.map((i) => i.match.source.id)).toEqual(["e2", "e1"]);
  });

  it("matches roles worded differently from the site to the right records", () => {
    const out = matchProposal(
      proposal({
        experience: [
          { fields: { org: "Harbour Labs", title: "Software Engineer" }, text: null },
          { fields: { org: "Harbour Labs", title: "Intern" }, text: null },
        ],
        education: [
          { fields: { org: "Accra Tech", subtitle: "BTech, Computer Science" }, text: null },
          { fields: { org: "Accra Tech", subtitle: "HND, Computer Science" }, text: null },
        ],
      }),
      { sources: SOURCES, entries: [] },
    );
    expect(out.map((i) => [i.key, i.match?.source.id])).toEqual([
      ["education:0", "e2"],
      ["education:1", "e1"],
      ["experience:0", "j2"],
      ["experience:1", "j1"],
    ]);
  });

  it("leaves an item unmatched when two records share its name and neither fits", () => {
    const out = matchProposal(
      proposal({ experience: [{ fields: { org: "Harbour Labs", title: "Manager" }, text: null }] }),
      { sources: SOURCES, entries: [] },
    );
    expect(out[0].match).toBeNull();
  });

  it("never uses a record twice", () => {
    const out = matchProposal(
      proposal({
        education: [
          { fields: { org: "Accra Tech", subtitle: "HND in Computer Science" }, text: null },
          { fields: { org: "Accra Tech", subtitle: "HND in Computer Science" }, text: null },
          { fields: { org: "Accra Tech", subtitle: "MSc" }, text: null },
        ],
      }),
      { sources: SOURCES, entries: [] },
    );
    expect(out.map((i) => i.match?.source.id ?? null)).toEqual(["e1", "e2", null]);
  });

  it("prefers a CV-only entry with the same name", () => {
    const entries = [
      {
        id: "entry.projects.cv-abc",
        section: "projects",
        source: null,
        fields: { title: "WasteFlow" },
      },
    ];
    const out = matchProposal(
      proposal({ projects: [{ fields: { title: "Waste Flow" }, text: null }] }),
      { sources: SOURCES, entries },
    );
    expect(out[0].match).toEqual({
      entryId: "entry.projects.cv-abc",
      label: "WasteFlow",
      source: null,
    });
  });

  it("leaves an unknown item unmatched and keeps its fields and text", () => {
    const text = { roleLine: "R", bullets: ["B"] };
    const out = matchProposal(proposal({ projects: [{ fields: { title: "Brand New" }, text }] }), {
      sources: SOURCES,
      entries: [],
    });
    expect(out).toEqual([
      { key: "projects:0", section: "projects", fields: { title: "Brand New" }, text, match: null },
    ]);
  });
});
