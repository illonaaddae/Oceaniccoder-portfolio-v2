import { describe, expect, it } from "vitest";
import { hiddenHandBuilt, liveClientProjects, mergeEarlier, type LiveRow } from "./projectsLive";
import type { EarlierProject } from "./earlierLive";

const SNAP: EarlierProject[] = [
  { id: "e1", name: "Kanban", line: "Boards.", stack: ["React"], liveUrl: "https://k.example" },
  { id: "e2", name: "Jammming", line: "Playlists.", stack: ["React"] },
];

// West Africa Wander's dashboard id, from caseStudies.json.
const HAND_BUILT_CLIENT = "a3fab6f3fd7bc365ace1";

describe("mergeEarlier", () => {
  it("keeps the snapshot when the dashboard has nothing new", () => {
    expect(mergeEarlier(SNAP, [])).toEqual(SNAP);
  });

  it("adds a new personal project from the dashboard, newest first", () => {
    const rows: LiveRow[] = [
      {
        $id: "n1",
        kind: "personal",
        title: "Older",
        description: "One.",
        technologies: ["Vue"],
        $createdAt: "2026-01-01",
      },
      {
        $id: "n2",
        kind: "personal",
        title: "Newer",
        description: "Two.",
        technologies: ["Svelte"],
        year: "2026",
        liveUrl: "https://newer.example",
        githubUrl: "https://github.com/x/newer",
        image: "https://img.example/a.png",
        status: "In Progress",
        $createdAt: "2026-12-01",
      },
    ];
    const out = mergeEarlier(SNAP, rows);
    expect(out.map((p) => p.id)).toEqual(["n2", "n1", "e1", "e2"]);
    expect(out[0]).toEqual({
      id: "n2",
      name: "Newer",
      line: "Two.",
      year: "2026",
      stack: ["Svelte"],
      liveUrl: "https://newer.example",
      codeUrl: "https://github.com/x/newer",
      image: "https://img.example/a.png",
      inProgress: true,
    });
  });

  it("leaves out rows with no kind, so old rows don't flood the list", () => {
    const out = mergeEarlier(SNAP, [{ $id: "x", title: "Untagged" }]);
    expect(out.map((p) => p.id)).toEqual(["e1", "e2"]);
  });

  it("moves a snapshot project out when she marks it as client work", () => {
    const out = mergeEarlier(SNAP, [{ $id: "e1", kind: "client", title: "Kanban" }]);
    expect(out.map((p) => p.id)).toEqual(["e2"]);
  });

  it("refreshes links from the dashboard and ignores links that aren't https", () => {
    const out = mergeEarlier(SNAP, [
      { $id: "e1", liveUrl: "javascript:alert(1)", image: "https://img.example/k.png" },
    ]);
    expect(out[0].liveUrl).toBe("https://k.example");
    expect(out[0].image).toBe("https://img.example/k.png");
  });

  it("never lists a hand-built client project as an earlier project", () => {
    const out = mergeEarlier(SNAP, [
      { $id: HAND_BUILT_CLIENT, kind: "personal", title: "West Africa Wander" },
    ]);
    expect(out.map((p) => p.id)).toEqual(["e1", "e2"]);
  });
});

describe("liveClientProjects", () => {
  it("turns a new client row into a project with its own page", () => {
    const [p] = liveClientProjects([
      {
        $id: "c9",
        kind: "client",
        title: "Accra Bakes",
        slug: "accra-bakes",
        description: "Orders and delivery for a bakery.",
        category: "Ordering & payments",
        technologies: ["Next.js"],
        year: "2027",
        liveUrl: "https://accrabakes.example",
        image: "https://img.example/bakes.png",
      },
    ]);
    expect(p).toMatchObject({
      slug: "accra-bakes",
      liveId: "c9",
      name: "Accra Bakes",
      line: "Orders and delivery for a bakery.",
      service: "Ordering & payments",
      url: "https://accrabakes.example",
      status: "Live",
      year: "2027",
      stack: ["Next.js"],
    });
    expect(p.desktop?.src).toBe("https://img.example/bakes.png");
  });

  it("skips the three hand-built client projects, personal rows and untitled rows", () => {
    const out = liveClientProjects([
      { $id: HAND_BUILT_CLIENT, kind: "client", title: "West Africa Wander" },
      { $id: "p1", kind: "personal", title: "Mine" },
      { $id: "c1", kind: "client" },
    ]);
    expect(out).toEqual([]);
  });

  it("falls back to the id when the slug is missing, unsafe or already taken", () => {
    const out = liveClientProjects([
      { $id: "c1", kind: "client", title: "A" },
      { $id: "c2", kind: "client", title: "B", slug: "../admin" },
      { $id: "c3", kind: "client", title: "C", slug: "west-africa-wander" },
    ]);
    expect(out.map((p) => p.slug)).toEqual(["c1", "c2", "c3"]);
  });

  it("doesn't call an unfinished project live", () => {
    const [p] = liveClientProjects([
      {
        $id: "c1",
        kind: "client",
        title: "A",
        liveUrl: "https://a.example",
        status: "In Progress",
      },
    ]);
    expect(p.status).toBeUndefined();
  });
});

describe("drafts stay off the public page", () => {
  it("drops a draft or planned personal project, new or from the snapshot", () => {
    const rows: LiveRow[] = [
      { $id: "e1", kind: "personal", status: "draft" },
      { $id: "n1", kind: "personal", title: "Planned", status: "Planning" },
      { $id: "n2", kind: "personal", title: "Done", status: "Completed" },
    ];
    expect(mergeEarlier(SNAP, rows).map((p) => p.name)).toEqual(["Done", "Jammming"]);
  });

  it("drops a draft or planned client project", () => {
    const rows: LiveRow[] = [
      { $id: "c1", kind: "client", title: "Draft", status: "Draft" },
      { $id: "c2", kind: "client", title: "Planned", status: "planning" },
      { $id: "c3", kind: "client", title: "Shipped", status: "Completed" },
    ];
    expect(liveClientProjects(rows).map((p) => p.name)).toEqual(["Shipped"]);
  });

  it("names a hand-built client project whose dashboard row is a draft", () => {
    expect(hiddenHandBuilt([{ $id: HAND_BUILT_CLIENT, kind: "client", status: "draft" }])).toEqual(
      new Set(["west-africa-wander"]),
    );
    expect(hiddenHandBuilt([{ $id: HAND_BUILT_CLIENT, status: "Completed" }]).size).toBe(0);
  });
});
