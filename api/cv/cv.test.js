// @vitest-environment node
/* global Buffer */
// Made-up people and organisations only (see shared/cv/fixture.js).
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const { createHandler } = await import("./index.js");
const { createFakeCvRepo } = await import("../shared/cv/repo.js");
const { renderCv } = await import("../shared/cv/render.js");
const { createFakeCvStore, containers, LATEST_NAME } = await import("../shared/cv/store.js");
// Required, not imported, so it is the same HttpError class the handler checks.
const { HttpError } = createRequire(import.meta.url)("../shared/http.js");

const NOW = new Date("2026-11-05T09:00:00.000Z");
const LATER = new Date("2026-11-06T09:00:00.000Z");

const JOB = {
  $id: "j1",
  $createdAt: "2025-11-01T00:00:00.000Z",
  role: "Software Engineer",
  company: "Brightpath Software",
  period: "November 2025 – Present",
  achievements: ["Building features for a scheduling web app."],
  order: 1,
};
const PROJECT = { $id: "p1", $createdAt: "2025-11-01T00:00:00.000Z", title: "Clinic Scheduler" };

const PROFILE = {
  header: {
    name: "Ama Mensah",
    title: "Software Engineer",
    lines: ["Kumasi, Ghana", "ama.mensah@example.com"],
    links: [{ label: "Portfolio Website", url: "https://ama-mensah.example.com/" }],
  },
  skills: [{ id: "s1", label: "Languages", items: "JavaScript, TypeScript" }],
};

const DRAFT = {
  roleLine: "Personal project | Web app | Developer",
  bullets: ["Built a booking flow.", "Added reminders.", "Tech stack: React"],
  warnings: ["No dates given."],
  usage: { model: "m", ms: 5, promptTokens: 10, completionTokens: 20, attempts: 1 },
};

// What the importer returns for a made-up CV (already checked).
const PROPOSAL = {
  header: { name: "Ama Mensah", title: "Software Engineer", location: "Kumasi, Ghana" },
  education: [{ fields: { org: "Coastal University", subtitle: "BSc" }, text: null }],
  experience: [
    {
      fields: { org: "Brightpath Software", title: "Software Engineer" },
      text: { roleLine: "", bullets: ["Built the scheduling app."] },
    },
  ],
  projects: [
    {
      fields: { title: "Clinic Scheduler" },
      text: { roleLine: "Personal project | Web app", bullets: ["Built a booking flow."] },
    },
    {
      fields: { title: "Brand New Tool" },
      text: { roleLine: "Personal project | CLI", bullets: ["Made a tool."] },
    },
  ],
  certifications: [],
  awards: [{ title: "Best Project", issuer: "", year: "2024" }],
  coCurricular: [],
  skills: [{ label: "Languages", items: "TypeScript, Python" }],
  footnotes: [],
  usage: { model: "m", ms: 5, promptTokens: 10, completionTokens: 20 },
};

// A made-up CV's text as the browser reads it, contact lines included.
const CV_TEXT = [
  "Ama Mensah",
  "Software Engineer",
  "Kumasi, Ghana",
  "+233 20 000 0000",
  "ama.mensah@example.com",
  "https://github.com/ama-m",
  "WORK EXPERIENCE",
  "Brightpath Software, Software Engineer, November 2025 – Present",
  "Built the scheduling app for clinics across the region, with reminders and payments.",
  "PROJECTS",
  "Clinic Scheduler: Personal project | Web app. Built a booking flow for clinic visits.",
].join("\n");

const SITE_PROJECT = {
  project: {
    $id: "p1",
    title: "Clinic Scheduler",
    description: "Books clinic visits.",
    technologies: ["React"],
    email: "private@example.com",
  },
  caseStudy: { challenge: "Paper queues." },
};

function setup({
  admin = true,
  docs = [],
  site = {},
  render = renderCv,
  ai = { enabled: true, cap: 30, model: "m" },
  drafter = vi.fn(async () => structuredClone(DRAFT)),
  projects = vi.fn(async () => structuredClone(SITE_PROJECT)),
  importer = vi.fn(async () => structuredClone(PROPOSAL)),
  store = createFakeCvStore(),
} = {}) {
  const refusal =
    admin === true ? null : admin === false ? { status: 401, error: "Sign in" } : admin;
  const repo = createFakeCvRepo(docs);
  const records = {
    education: [],
    journey: [JOB],
    projects: [PROJECT],
    certifications: [],
    ...site,
  };
  const sites = vi.fn(async () => structuredClone(records));
  let now = NOW;
  const handler = createHandler({
    requireAdmin: async () => refusal ?? { user: { email: "owner@example.com" } },
    repo: () => repo,
    sites,
    render,
    ai,
    drafter: () => drafter,
    importer: () => importer,
    projects,
    store: () => store,
    now: () => now,
  });
  // Like a client that has just loaded: a write without its own `version`
  // carries the current one. Tests about stale screens pass theirs.
  const call = async (body) => {
    if (body.action !== "load" && !("version" in body))
      body = { ...body, version: (await repo.read()).version };
    const context = { log: { error: vi.fn(), warn: vi.fn() } };
    await handler(context, { method: "POST", body, headers: {} });
    return { status: context.res.status, body: JSON.parse(context.res.body), context };
  };
  return {
    repo,
    store,
    sites,
    records,
    call,
    drafter,
    importer,
    projects,
    later: () => (now = LATER),
  };
}

describe("staticwebapp.config.json", () => {
  // SWA matches a route exactly unless it ends in a wildcard.
  it("keeps every /api/cv path behind the admin role", async () => {
    const { readFile } = await import("node:fs/promises");
    const config = JSON.parse(
      await readFile(new URL("../../public/staticwebapp.config.json", import.meta.url), "utf8"),
    );
    const adminOnly = (path) =>
      config.routes.some(
        (r) =>
          r.allowedRoles?.includes("admin") &&
          (r.route.endsWith("*") ? path.startsWith(r.route.slice(0, -1)) : path === r.route),
      );
    for (const path of ["/api/cv", "/api/cv/", "/api/cv/load"]) expect(adminOnly(path)).toBe(true);
  });

  it("sends /cv to the published CV, for anyone", async () => {
    const { readFile } = await import("node:fs/promises");
    const config = JSON.parse(
      await readFile(new URL("../../public/staticwebapp.config.json", import.meta.url), "utf8"),
    );
    const route = config.routes.find((r) => r.route === "/cv");
    expect(route).toEqual({
      route: "/cv",
      // The account is production's (CLAUDE.md); the container and file are
      // the store's defaults, so renaming either fails here.
      redirect: `https://oceaniccodermedia.blob.core.windows.net/${containers({}).latest}/${LATEST_NAME}`,
      statusCode: 302,
    });
  });
});

describe("/api/cv auth and dispatch", () => {
  it("refuses callers who aren't the admin and reads nothing", async () => {
    const { call, repo, sites } = setup({ admin: false });
    const spy = vi.spyOn(repo, "read");
    for (const action of ["load", "saveProfile", "deleteEntry"]) {
      const res = await call({ action, version: null });
      expect(res.status).toBe(401);
    }
    expect(spy).not.toHaveBeenCalled();
    expect(sites).not.toHaveBeenCalled();
  });

  it("passes a signed-in non-admin's 403 through, reading nothing", async () => {
    const { call, repo, sites } = setup({ admin: { status: 403, error: "Not the admin" } });
    const spy = vi.spyOn(repo, "read");
    for (const action of ["load", "preview", "saveEntry"]) {
      const res = await call({ action, version: null });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe("Not the admin");
    }
    expect(spy).not.toHaveBeenCalled();
    expect(sites).not.toHaveBeenCalled();
  });

  it("rejects unknown actions, including inherited object keys", async () => {
    const { call } = setup();
    expect((await call({ action: "toString" })).status).toBe(400);
    expect((await call({ action: "unpublish" })).status).toBe(400);
    expect((await call({ action: "draft" })).status).toBe(400);
  });

  it("answers 500 without details when the store fails", async () => {
    const { call, repo } = setup();
    vi.spyOn(repo, "read").mockRejectedValueOnce(new Error("Cosmos down: secret detail"));
    const res = await call({ action: "load" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});

describe("load", () => {
  it("returns an empty store, the site records, the version and the warnings", async () => {
    const { call } = setup();
    const res = await call({ action: "load" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ai: { enabled: true, used: 0, cap: 30 },
      profile: null,
      entries: [],
      sources: { education: [], journey: [JOB], projects: [PROJECT], certifications: [] },
      sections: {
        education: [],
        experience: [{ id: "entry.experience.j1", show: true, orphan: false }],
        projects: [{ id: "entry.projects.p1", show: true, orphan: false }],
        certifications: [],
      },
      warnings: [
        expect.objectContaining({ code: "no-profile" }),
        expect.objectContaining({ code: "waiting-for-approval", entryId: "entry.projects.p1" }),
      ],
      publish: null,
      version: null,
    });
  });
});

describe("saveProfile", () => {
  it("creates the profile in the 'me' partition, then replaces it", async () => {
    const { call, later } = setup();
    const first = await call({ action: "saveProfile", profile: PROFILE });
    expect(first.status).toBe(200);
    expect(first.body.profile).toMatchObject({
      id: "profile",
      scope: "me",
      kind: "profile",
      references: { mode: "on-request", text: "Available upon request" },
      createdAt: NOW.toISOString(),
    });
    later();
    const second = await call({
      action: "saveProfile",
      profile: { ...PROFILE, header: { ...PROFILE.header, title: "Frontend Engineer" } },
    });
    expect(second.body.profile).toMatchObject({
      header: { title: "Frontend Engineer" },
      createdAt: NOW.toISOString(),
      updatedAt: LATER.toISOString(),
    });
    const loaded = await call({ action: "load" });
    expect(loaded.body.profile.header.title).toBe("Frontend Engineer");
    expect(loaded.body.warnings.map((w) => w.code)).not.toContain("no-profile");
  });

  it("rejects invalid input and writes nothing", async () => {
    const { call, repo } = setup();
    const bad = {
      ...PROFILE,
      header: { ...PROFILE.header, links: [{ label: "X", url: "javascript:alert(1)" }] },
    };
    const res = await call({ action: "saveProfile", profile: bad });
    expect(res.status).toBe(400);
    expect((await call({ action: "saveProfile" })).status).toBe(400);
    expect(repo.docs.size).toBe(0);
  });
});

describe("stale screens", () => {
  // Each write, given a body that succeeds on a fresh screen. `prepare` runs first.
  const WRITES = [
    {
      action: "saveEntry",
      body: async () => ({
        entry: { source: { collection: "journey", id: "j1" }, fields: { location: "Remote" } },
      }),
    },
    {
      action: "reorder",
      body: async () => ({ section: "projects", ids: ["entry.projects.p1"] }),
    },
    {
      action: "deleteEntry",
      body: async (call) => ({
        id: (
          await call({
            action: "saveEntry",
            entry: { section: "projects", fields: { title: "Ops Suite" } },
          })
        ).body.entry.id,
      }),
    },
    { action: "draft", body: async () => ({ id: "entry.projects.p1" }) },
    {
      action: "approveDraft",
      body: async (call) => {
        await call({ action: "draft", id: "entry.projects.p1" });
        return { id: "entry.projects.p1", roleLine: "R", bullets: ["B"] };
      },
    },
    {
      action: "discardDraft",
      body: async (call) => {
        await call({ action: "draft", id: "entry.projects.p1" });
        return { id: "entry.projects.p1" };
      },
    },
  ];

  it.each(WRITES)("refuses $action from a stale screen and writes nothing", async (write) => {
    const { call, repo } = setup();
    const body = await write.body(call);
    const stale = (await call({ action: "load" })).body.version;
    await call({ action: "saveProfile", profile: PROFILE });
    const before = structuredClone([...repo.docs.values()]);
    const res = await call({ action: write.action, ...body, version: stale });
    expect(res.status).toBe(409);
    expect([...repo.docs.values()]).toEqual(before);
  });

  it.each(WRITES)("refuses $action with no version and writes nothing", async (write) => {
    const { call, repo } = setup();
    const body = await write.body(call);
    const before = structuredClone([...repo.docs.values()]);
    const res = await call({ action: write.action, ...body, version: undefined });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/version is missing/);
    expect([...repo.docs.values()]).toEqual(before);
  });

  it("refuses a write from a screen loaded before another write, and writes nothing", async () => {
    const { call, repo } = setup();
    await call({ action: "saveProfile", profile: PROFILE });
    const stale = (await call({ action: "load" })).body.version;
    expect(typeof stale).toBe("string");
    expect(
      (await call({ action: "saveProfile", profile: { ...PROFILE, skills: [] }, version: stale }))
        .status,
    ).toBe(200);
    const before = structuredClone([...repo.docs.values()]);
    const res = await call({
      action: "setShown",
      id: "entry.experience.j1",
      show: false,
      version: stale,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Something changed since this loaded. Refresh to see the latest.");
    expect([...repo.docs.values()]).toEqual(before);
  });

  it("refuses the first write when the screen loaded an empty store that is no longer empty", async () => {
    const { call } = setup();
    await call({ action: "saveProfile", profile: PROFILE });
    const res = await call({ action: "saveProfile", profile: PROFILE, version: null });
    expect(res.status).toBe(409);
  });

  it("refuses a write whose version is not valid", async () => {
    const { call, repo } = setup();
    const res = await call({ action: "saveProfile", profile: PROFILE, version: 7 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The CV version is missing. Refresh and try again.");
    expect(repo.docs.size).toBe(0);
  });
});

describe("saveEntry", () => {
  it("creates a linked entry with an id from its site item, shown by default", async () => {
    const { call } = setup();
    const res = await call({
      action: "saveEntry",
      entry: { source: { collection: "journey", id: "j1" }, fields: { location: "Remote" } },
    });
    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      id: "entry.experience.j1",
      scope: "me",
      kind: "entry",
      section: "experience",
      source: { collection: "journey", id: "j1" },
      show: true,
      order: 0,
      fields: { location: "Remote" },
      approved: null,
      draft: null,
    });
  });

  it("refuses a link to a site item that doesn't exist", async () => {
    const { call, repo } = setup();
    const res = await call({
      action: "saveEntry",
      entry: { source: { collection: "journey", id: "nope" } },
    });
    expect(res.status).toBe(404);
    expect(repo.docs.size).toBe(0);
  });

  it("refuses an id that doesn't match the linked site item", async () => {
    const { call } = setup();
    const res = await call({
      action: "saveEntry",
      entry: { id: "entry.experience.other", source: { collection: "journey", id: "j1" } },
    });
    expect(res.status).toBe(400);
  });

  it("creates CV-only entries at the top of their section and edits them in place", async () => {
    const { call } = setup();
    const a = (
      await call({
        action: "saveEntry",
        entry: { section: "projects", fields: { title: "Ops Suite" } },
      })
    ).body.entry;
    expect(a.id).toMatch(/^entry\.projects\.cv-[0-9a-f]{20}$/);
    expect(a.source).toBeNull();
    const b = (
      await call({
        action: "saveEntry",
        entry: { section: "projects", fields: { title: "Second" } },
      })
    ).body.entry;
    expect(b.order).toBeLessThan(a.order);

    const edited = await call({
      action: "saveEntry",
      entry: { id: a.id, section: "projects", fields: { title: "Ops Suite v2" }, order: a.order },
    });
    expect(edited.status).toBe(200);
    expect(edited.body.entry).toMatchObject({ id: a.id, fields: { title: "Ops Suite v2" } });
    expect(edited.body.entry.createdAt).toBe(a.createdAt);
  });

  it("refuses to edit a CV-only entry that is gone, or move it to another section", async () => {
    const { call } = setup();
    const gone = await call({
      action: "saveEntry",
      entry: { id: "entry.projects.cv-0000", section: "projects", fields: { title: "X" } },
    });
    expect(gone.status).toBe(404);
    const a = (
      await call({ action: "saveEntry", entry: { section: "projects", fields: { title: "Ops" } } })
    ).body.entry;
    const moved = await call({
      action: "saveEntry",
      entry: { id: a.id, section: "certifications", fields: { title: "Ops" } },
    });
    expect(moved.status).toBe(400);
  });

  it("stamps approved text when it changes, keeps the stamp when it doesn't, and keeps the draft", async () => {
    const draft = { roleLine: "Draft", bullets: ["Draft bullet."] };
    const { call, later, repo } = setup({
      docs: [
        {
          id: "entry.projects.p1",
          scope: "me",
          kind: "entry",
          section: "projects",
          source: { collection: "projects", id: "p1" },
          show: true,
          order: 10,
          fields: {},
          approved: null,
          draft,
          sourceNotes: "",
          createdAt: NOW.toISOString(),
          updatedAt: NOW.toISOString(),
        },
      ],
    });
    const approved = {
      roleLine: "Brightpath | Web | Engineer",
      bullets: ["Built the booking flow."],
    };
    const source = { collection: "projects", id: "p1" };
    const first = await call({ action: "saveEntry", entry: { source, approved, draft: null } });
    expect(first.body.entry.approved).toEqual({ ...approved, approvedAt: NOW.toISOString() });
    expect(first.body.entry.draft).toEqual(draft);
    expect(first.body.entry.order).toBe(10);

    later();
    const same = await call({ action: "saveEntry", entry: { source, approved, show: false } });
    expect(same.body.entry.approved.approvedAt).toBe(NOW.toISOString());
    const changed = await call({
      action: "saveEntry",
      entry: { source, approved: { ...approved, bullets: ["Built and shipped it."] } },
    });
    expect(changed.body.entry.approved.approvedAt).toBe(LATER.toISOString());
    expect(repo.docs.get("entry.projects.p1").draft).toEqual(draft);

    const loaded = await call({ action: "load" });
    expect(loaded.body.warnings.map((w) => w.code)).not.toContain("waiting-for-approval");
  });

  it("refuses a new entry when the section is full", async () => {
    const docs = Array.from({ length: 90 }, (_, i) => ({
      id: `entry.certifications.cv-${i}`,
      scope: "me",
      kind: "entry",
      section: "certifications",
      source: null,
      show: true,
      order: i,
      fields: { title: `Cert ${i}` },
    }));
    const { call } = setup({ docs });
    const res = await call({
      action: "saveEntry",
      entry: { section: "certifications", fields: { title: "One more" } },
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("full");
  });
});

describe("setShown", () => {
  it("creates a hidden entry for a site item that had none", async () => {
    const { call } = setup();
    const res = await call({ action: "setShown", id: "entry.experience.j1", show: false });
    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      id: "entry.experience.j1",
      section: "experience",
      source: { collection: "journey", id: "j1" },
      show: false,
    });
    const loaded = await call({ action: "load" });
    expect(loaded.body.entries).toHaveLength(1);
  });

  it("flips an existing entry and nothing else", async () => {
    const { call } = setup();
    const created = (
      await call({
        action: "saveEntry",
        entry: { source: { collection: "journey", id: "j1" }, fields: { location: "Remote" } },
      })
    ).body.entry;
    const res = await call({ action: "setShown", id: created.id, show: false });
    expect(res.body.entry).toEqual({ ...created, show: false });
  });

  it("answers 404 for an item that doesn't exist and 400 for a show that isn't a boolean", async () => {
    const { call } = setup();
    expect(
      (await call({ action: "setShown", id: "entry.experience.nope", show: true })).status,
    ).toBe(404);
    expect((await call({ action: "setShown", id: "entry.experience.j1", show: "no" })).status).toBe(
      400,
    );
    expect((await call({ action: "setShown", id: "profile", show: true })).status).toBe(400);
  });
});

describe("reorder", () => {
  it("orders the whole section, creating entries for site items that had none", async () => {
    const jobs = [JOB, { ...JOB, $id: "j2", company: "Riverbank Media" }];
    const { call } = setup({ site: { journey: jobs } });
    const cvOnly = (
      await call({ action: "saveEntry", entry: { section: "experience", fields: { org: "Club" } } })
    ).body.entry;
    const ids = [cvOnly.id, "entry.experience.j2", "entry.experience.j1"];
    const res = await call({ action: "reorder", section: "experience", ids });
    expect(res.status).toBe(200);
    expect(res.body.entries.map((e) => [e.id, e.order, e.show])).toEqual([
      [cvOnly.id, 10, true],
      ["entry.experience.j2", 20, true],
      ["entry.experience.j1", 30, true],
    ]);
    const loaded = await call({ action: "load" });
    expect(loaded.body.entries).toHaveLength(3);
    expect(loaded.body.sections.experience.map((item) => item.id)).toEqual(ids);
  });

  it("keeps an education row hidden on the site hidden when it gets an entry", async () => {
    const { call } = setup({
      site: { education: [{ $id: "e1", institution: "Night School", isVisible: false }] },
    });
    const res = await call({
      action: "reorder",
      section: "education",
      ids: ["entry.education.e1"],
    });
    expect(res.body.entries[0].show).toBe(false);
  });

  it("refuses an order that leaves out or adds an item, and writes nothing", async () => {
    const jobs = [JOB, { ...JOB, $id: "j2" }];
    const { call, repo } = setup({ site: { journey: jobs } });
    const missing = await call({
      action: "reorder",
      section: "experience",
      ids: ["entry.experience.j1"],
    });
    expect(missing.status).toBe(409);
    const extra = await call({
      action: "reorder",
      section: "experience",
      ids: ["entry.experience.j1", "entry.experience.j2", "entry.experience.j3"],
    });
    expect(extra.status).toBe(409);
    expect(repo.docs.size).toBe(0);
  });
});

describe("deleteEntry", () => {
  it("deletes a CV-only entry", async () => {
    const { call, repo } = setup();
    const { entry } = (
      await call({ action: "saveEntry", entry: { section: "projects", fields: { title: "Ops" } } })
    ).body;
    const res = await call({ action: "deleteEntry", id: entry.id });
    expect(res.body).toEqual({ deleted: entry.id });
    expect(repo.docs.has(entry.id)).toBe(false);
  });

  it("won't delete the entry of a live site item, which would put it back on the CV", async () => {
    const { call, repo } = setup();
    await call({ action: "setShown", id: "entry.experience.j1", show: false });
    const res = await call({ action: "deleteEntry", id: "entry.experience.j1" });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("Hide it instead");
    expect(repo.docs.has("entry.experience.j1")).toBe(true);
  });

  it("deletes an entry whose site item is gone", async () => {
    const { call, records, repo } = setup();
    await call({ action: "setShown", id: "entry.experience.j1", show: false });
    records.journey = [];
    const loaded = await call({ action: "load" });
    expect(loaded.body.warnings.map((w) => w.code)).toContain("orphan");
    expect(loaded.body.sections.experience).toEqual([
      { id: "entry.experience.j1", show: false, orphan: true },
    ]);
    const res = await call({ action: "deleteEntry", id: "entry.experience.j1" });
    expect(res.status).toBe(200);
    expect(repo.docs.has("entry.experience.j1")).toBe(false);
  });

  it("answers 404 for an entry that doesn't exist", async () => {
    const { call } = setup();
    expect((await call({ action: "deleteEntry", id: "entry.projects.cv-0" })).status).toBe(404);
  });
});

describe("preview", () => {
  it("renders the store and the site into a PDF without writing anything", async () => {
    const { call, repo } = setup();
    await call({ action: "saveProfile", profile: PROFILE });
    const before = await repo.read();
    const res = await call({ action: "preview" });
    expect(res.status).toBe(200);
    const pdf = Buffer.from(res.body.pdfBase64, "base64");
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(res.body.pages).toBe(1);
    // The project has no approved text, so it is left off and reported.
    expect(res.body.warnings).toEqual([
      expect.objectContaining({ code: "waiting-for-approval", entryId: "entry.projects.p1" }),
    ]);
    expect((await repo.read()).version).toBe(before.version);
  });

  it("passes the resolved CV to the renderer and adds its warnings after the join's", async () => {
    const render = vi.fn(async () => ({
      pdf: Buffer.from("%PDF-1.3 made up"),
      pages: 4,
      warnings: [{ code: "pages", message: "The CV runs to 4 pages; the current one is 3." }],
    }));
    const { call } = setup({ render });
    await call({ action: "saveProfile", profile: PROFILE });
    const res = await call({ action: "preview" });
    expect(res.status).toBe(200);
    const [cv, options] = render.mock.calls[0];
    expect(cv.header.name).toBe("Ama Mensah");
    expect(cv.experience).toEqual([
      expect.objectContaining({ org: "Brightpath Software", title: "Software Engineer" }),
    ]);
    expect(cv.projects).toEqual([]);
    expect(options).toEqual({ creationDate: NOW });
    expect(res.body.pages).toBe(4);
    expect(res.body.warnings.map((w) => [w.code, w.entryId])).toEqual([
      ["waiting-for-approval", "entry.projects.p1"],
      ["pages", null],
    ]);
  });

  it("answers 422 when there is nothing to put on the CV", async () => {
    const render = vi.fn();
    const { call } = setup({ render, site: { journey: [], projects: [] } });
    const res = await call({ action: "preview" });
    expect(res.status).toBe(422);
    expect(render).not.toHaveBeenCalled();
  });

  it("refuses to send a PDF over the size cap", async () => {
    const render = vi.fn(async () => ({
      pdf: Buffer.alloc(2 * 1024 * 1024 + 1),
      pages: 1,
      warnings: [],
    }));
    const { call } = setup({ render });
    const res = await call({ action: "preview" });
    expect(res.status).toBe(500);
    expect(res.body.pdfBase64).toBeUndefined();
  });

  it("answers 500 without details when the render fails", async () => {
    const render = vi.fn(async () => {
      throw new Error("font table broken: secret detail");
    });
    const { call } = setup({ render });
    const res = await call({ action: "preview" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});

describe("AI drafts", () => {
  const usage = (repo) => repo.docs.get("cv-ai-usage");
  const stored = (repo, id = "entry.projects.p1") => repo.docs.get(id);

  it("reports whether AI is on and today's use in load", async () => {
    expect((await setup().call({ action: "load" })).body.ai).toEqual({
      enabled: true,
      used: 0,
      cap: 30,
    });
    const off = setup({ ai: { enabled: false, cap: 30, model: "m" } });
    expect((await off.call({ action: "load" })).body.ai.enabled).toBe(false);
    const named = setup({ ai: { enabled: true, cap: 30, model: "m", service: "OpenAI" } });
    expect((await named.call({ action: "load" })).body.ai.service).toBe("OpenAI");
  });

  it("drafts a site project from its full record, and counts it", async () => {
    const { call, repo, drafter, projects } = setup();
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(200);
    expect(res.body.entry).toMatchObject({
      id: "entry.projects.p1",
      show: true,
      approved: null,
      draft: {
        roleLine: DRAFT.roleLine,
        bullets: DRAFT.bullets,
        warnings: DRAFT.warnings,
        createdAt: NOW.toISOString(),
      },
    });
    expect(stored(repo).draft.bullets).toEqual(DRAFT.bullets);
    expect(usage(repo)).toMatchObject({ kind: "usage", day: "2026-11-05", count: 1 });
    expect(projects).toHaveBeenCalledWith("p1");
    const prompt = JSON.stringify(drafter.mock.calls[0][0]);
    expect(prompt).toContain("Clinic Scheduler");
    expect(prompt).toContain("Paper queues.");
    expect(prompt).not.toContain("private@example.com");
    expect((await call({ action: "load" })).body.ai.used).toBe(1);
  });

  it("drafts a CV-only project from its notes without reading the site", async () => {
    const { call, drafter, projects } = setup();
    const { id } = (
      await call({
        action: "saveEntry",
        entry: { section: "projects", fields: { title: "Ops Suite" }, sourceNotes: "Ran ops." },
      })
    ).body.entry;
    expect((await call({ action: "draft", id })).status).toBe(200);
    expect(projects).not.toHaveBeenCalled();
    const prompt = JSON.stringify(drafter.mock.calls[0][0]);
    expect(prompt).toContain("Ops Suite");
    expect(prompt).toContain("Ran ops.");
  });

  it("refuses when AI is off, reading and writing nothing", async () => {
    const { call, repo, drafter, projects } = setup({
      ai: { enabled: false, cap: 30, model: "m" },
    });
    const spy = vi.spyOn(repo, "write");
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(503);
    expect(drafter).not.toHaveBeenCalled();
    expect(projects).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it("stops at the daily cap before asking the AI", async () => {
    const { call, drafter } = setup({
      docs: [{ id: "cv-ai-usage", scope: "me", kind: "usage", day: "2026-11-05", count: 30 }],
    });
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe(
      "You've used today's 30 AI drafts. Write this one by hand or try tomorrow.",
    );
    expect(drafter).not.toHaveBeenCalled();
  });

  it("a new day starts at zero", async () => {
    const { call, repo } = setup({
      docs: [{ id: "cv-ai-usage", scope: "me", kind: "usage", day: "2026-11-04", count: 30 }],
    });
    expect((await call({ action: "draft", id: "entry.projects.p1" })).status).toBe(200);
    expect(usage(repo)).toMatchObject({ day: "2026-11-05", count: 1 });
  });

  it("parallel drafts make one call", async () => {
    const { call, repo, drafter } = setup();
    const version = (await repo.read()).version;
    const results = await Promise.all([
      call({ action: "draft", id: "entry.projects.p1", version }),
      call({ action: "draft", id: "entry.projects.p1", version }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(drafter).toHaveBeenCalledTimes(1);
    expect(usage(repo).count).toBe(1);
  });

  it("keeps edits made during the call", async () => {
    let call;
    const drafter = vi.fn(async () => {
      await call({ action: "setShown", id: "entry.projects.p1", show: false });
      return structuredClone(DRAFT);
    });
    const t = setup({ drafter });
    call = t.call;
    expect((await call({ action: "draft", id: "entry.projects.p1" })).status).toBe(200);
    expect(stored(t.repo)).toMatchObject({ show: false, draft: { roleLine: DRAFT.roleLine } });
  });

  it("keeps an edit sent with the version loaded before the draft", async () => {
    let t;
    let before;
    const drafter = vi.fn(async () => {
      const res = await t.call({
        action: "setShown",
        id: "entry.projects.p1",
        show: false,
        version: before,
      });
      if (res.status !== 200) throw new Error(`edit refused: ${res.status}`);
      return structuredClone(DRAFT);
    });
    t = setup({ drafter });
    before = (await t.repo.read()).version;
    const res = await t.call({ action: "draft", id: "entry.projects.p1", version: before });
    expect(res.status).toBe(200);
    expect(stored(t.repo)).toMatchObject({ show: false, draft: { roleLine: DRAFT.roleLine } });
  });

  it("leaves the CV version alone when the call fails", async () => {
    const drafter = vi.fn(async () => {
      throw new HttpError(502, "The AI's answer couldn't be used. Try again.");
    });
    const { call, repo } = setup({ drafter });
    const before = (await repo.read()).version;
    expect((await call({ action: "draft", id: "entry.projects.p1" })).status).toBe(502);
    expect((await repo.read()).version).toBe(before);
    expect(usage(repo).count).toBe(1);
  });

  it("sends the two newest other approved projects as examples, and no drafts", async () => {
    const project = (key, approvedAt, extra = {}) => ({
      id: `entry.projects.cv-${key}`,
      scope: "me",
      kind: "entry",
      section: "projects",
      source: null,
      show: true,
      order: 0,
      fields: { title: key },
      approved: approvedAt
        ? { roleLine: `Role ${key}`, bullets: [`Bullet ${key}`], approvedAt }
        : null,
      ...extra,
    });
    const docs = [
      project("old", "2026-01-01T00:00:00.000Z"),
      project("mid", "2026-06-01T00:00:00.000Z"),
      project("new", "2026-11-01T00:00:00.000Z"),
      project("drafted", null, { draft: { roleLine: "Role drafted", bullets: ["x"] } }),
      {
        ...project("self", "2026-12-01T00:00:00.000Z"),
        id: "entry.projects.p1",
        source: { collection: "projects", id: "p1" },
      },
    ];
    const { call, drafter } = setup({ docs });
    expect((await call({ action: "draft", id: "entry.projects.p1" })).status).toBe(200);
    const sent = drafter.mock.calls[0][0].map((m) => m.content).join("\n");
    expect(sent).toContain("Role new");
    expect(sent).toContain("Role mid");
    expect(sent).not.toContain("Role old");
    expect(sent).not.toContain("Role drafted");
    expect(sent).not.toContain("Role self");
  });

  it("gives up after a second clash when saving the draft, and doesn't retry other errors", async () => {
    for (const [error, writes] of [
      [new HttpError(409, "Something changed."), 2],
      [new Error("boom"), 1],
    ]) {
      const t = setup();
      const write = vi.spyOn(t.repo, "write").mockRejectedValue(error);
      const res = await t.call({ action: "draft", id: "entry.projects.p1" });
      expect(res.status).toBe(error.status ?? 500);
      expect(write).toHaveBeenCalledTimes(writes);
    }
  });

  it("counts a failed call and stores no draft", async () => {
    const drafter = vi.fn(async () => {
      throw new HttpError(503, "The AI didn't answer in time. Try again.");
    });
    const { call, repo } = setup({ drafter });
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("The AI didn't answer in time. Try again.");
    expect(usage(repo).count).toBe(1);
    expect(stored(repo)?.draft ?? null).toBeNull();
  });

  it("answers 404 when the site project is gone", async () => {
    const { call, repo } = setup({ projects: vi.fn(async () => null) });
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(404);
    expect(stored(repo)).toBeUndefined();
  });

  it("only drafts projects", async () => {
    const { call, drafter } = setup();
    expect((await call({ action: "draft", id: "entry.experience.j1" })).status).toBe(400);
    expect(drafter).not.toHaveBeenCalled();
  });

  it("slows down a burst of drafts", async () => {
    const { call, drafter } = setup();
    for (let i = 0; i < 3; i += 1)
      expect((await call({ action: "draft", id: "entry.projects.p1" })).status).toBe(200);
    const res = await call({ action: "draft", id: "entry.projects.p1" });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe("Wait a moment before drafting again.");
    expect(drafter).toHaveBeenCalledTimes(3);
  });

  it("approves the edited draft and clears it", async () => {
    const { call, repo } = setup();
    await call({ action: "draft", id: "entry.projects.p1" });
    const res = await call({
      action: "approveDraft",
      id: "entry.projects.p1",
      roleLine: "Edited | Web app | Developer",
      bullets: ["Built a booking flow.", "Shipped it."],
    });
    expect(res.status).toBe(200);
    expect(stored(repo)).toMatchObject({
      approved: {
        roleLine: "Edited | Web app | Developer",
        bullets: ["Built a booking flow.", "Shipped it."],
        approvedAt: NOW.toISOString(),
      },
      draft: null,
    });
  });

  it("refuses an approval with too many bullets, or with no draft", async () => {
    const { call } = setup();
    await call({ action: "draft", id: "entry.projects.p1" });
    const many = await call({
      action: "approveDraft",
      id: "entry.projects.p1",
      roleLine: "R",
      bullets: ["1", "2", "3", "4", "5", "6", "7"],
    });
    expect(many.status).toBe(400);
    await call({ action: "discardDraft", id: "entry.projects.p1" });
    const none = await call({
      action: "approveDraft",
      id: "entry.projects.p1",
      roleLine: "R",
      bullets: ["B"],
    });
    expect(none.status).toBe(409);
    expect(none.body.error).toBe("There is no draft to approve. Refresh and try again.");
  });

  it("discards a draft and keeps the approved text", async () => {
    const { call, repo } = setup();
    await call({ action: "draft", id: "entry.projects.p1" });
    await call({ action: "approveDraft", id: "entry.projects.p1", roleLine: "R", bullets: ["B"] });
    await call({ action: "draft", id: "entry.projects.p1" });
    expect((await call({ action: "discardDraft", id: "entry.projects.p1" })).status).toBe(200);
    expect(stored(repo)).toMatchObject({ draft: null, approved: { roleLine: "R" } });
  });
});

describe("AI project text", () => {
  const stored = (repo, id = "entry.projects.p1") => repo.docs.get(id);

  it("writes a project's text with AI, and load shows it as AI text", async () => {
    const { call, drafter } = setup();
    const res = await call({ action: "writeWithAi", id: "entry.projects.p1" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "written" });
    expect(drafter).toHaveBeenCalledTimes(1);
    const entry = (await call({ action: "load" })).body.entries.find(
      (e) => e.id === "entry.projects.p1",
    );
    expect(entry.approved).toMatchObject({ roleLine: DRAFT.roleLine, by: "ai" });
  });

  it("answers 429 with the cap message when today's AI use is spent", async () => {
    const { call, drafter } = setup({ ai: { enabled: true, cap: 0, model: "m" } });
    const res = await call({ action: "writeWithAi", id: "entry.projects.p1" });
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/today/i);
    expect(drafter).not.toHaveBeenCalled();
  });

  it("answers 502 when the AI fails, and 503 when it isn't set up", async () => {
    const failing = setup({
      drafter: vi.fn(async () => {
        throw new HttpError(502, "The AI service had a problem. Try again.");
      }),
    });
    const res = await failing.call({ action: "writeWithAi", id: "entry.projects.p1" });
    expect(res.status).toBe(502);
    expect(res.body.error).toBe("The AI service had a problem. Try again.");
    const off = setup({ ai: { enabled: false, cap: 30, model: "m" } });
    expect((await off.call({ action: "writeWithAi", id: "entry.projects.p1" })).status).toBe(503);
  });

  it("only writes projects", async () => {
    const { call } = setup();
    expect((await call({ action: "writeWithAi", id: "entry.experience.j1" })).status).toBe(400);
  });

  it("lets a bulk run write more than three in a minute", async () => {
    const site = {
      projects: [1, 2, 3, 4, 5].map((n) => ({ ...PROJECT, $id: `p${n}`, title: `P${n}` })),
    };
    const { call } = setup({ site });
    for (const n of [1, 2, 3, 4, 5]) {
      const res = await call({ action: "writeWithAi", id: `entry.projects.p${n}` });
      expect(res.status).toBe(200);
    }
  });

  it("doesn't rebuild the published CV itself", async () => {
    const { AUTO_TRIGGERS } = await import("./index.js");
    expect(AUTO_TRIGGERS).not.toHaveProperty("writeWithAi");
    expect(AUTO_TRIGGERS).not.toHaveProperty("confirmText");
  });

  it("marks AI text as checked, so it becomes the owner's", async () => {
    const { call, repo } = setup();
    await call({ action: "writeWithAi", id: "entry.projects.p1" });
    const res = await call({ action: "confirmText", id: "entry.projects.p1" });
    expect(res.status).toBe(200);
    expect(stored(repo).approved).toMatchObject({ roleLine: DRAFT.roleLine });
    expect(stored(repo).approved).not.toHaveProperty("by");
    expect(stored(repo).approved).not.toHaveProperty("warnings");
    expect(stored(repo).approved).not.toHaveProperty("factsHash");
  });

  it("saving the entry's edit form makes AI text hers, even with the text unchanged", async () => {
    const { call, repo } = setup();
    await call({ action: "writeWithAi", id: "entry.projects.p1" });
    const { roleLine, bullets } = stored(repo).approved;
    const source = { collection: "projects", id: "p1" };
    await call({ action: "saveEntry", entry: { source, approved: { roleLine, bullets } } });
    expect(stored(repo).approved).toMatchObject({ roleLine, bullets });
    expect(stored(repo).approved).not.toHaveProperty("by");
    expect(stored(repo).approved).not.toHaveProperty("factsHash");
    expect(stored(repo).approved).not.toHaveProperty("warnings");
  });

  it("refuses to mark text that isn't AI text", async () => {
    const { call } = setup();
    await call({ action: "draft", id: "entry.projects.p1" });
    await call({ action: "approveDraft", id: "entry.projects.p1", roleLine: "R", bullets: ["B"] });
    expect((await call({ action: "confirmText", id: "entry.projects.p1" })).status).toBe(409);
    expect((await call({ action: "confirmText", id: "entry.projects.p9" })).status).toBe(404);
  });
});

describe("CV import", () => {
  const usage = (repo) => repo.docs.get("cv-ai-usage");
  const entries = (repo) => [...repo.docs.values()].filter((d) => d.kind === "entry");
  const preview = (call, extra = {}) => call({ action: "importPreview", text: CV_TEXT, ...extra });

  async function previewed(t) {
    const res = await preview(t.call);
    expect(res.status).toBe(200);
    return res.body;
  }
  // The apply body the review screen sends with every item ticked.
  const applyBody = (p) => ({
    action: "importApply",
    header: p.header,
    awards: p.awards,
    coCurricular: p.coCurricular,
    skills: p.skills,
    footnotes: p.footnotes,
    items: p.items.map(({ section, fields, text }) => ({ section, fields, text })),
  });

  it.each([
    ["too short", "x".repeat(150)],
    ["too long", "x".repeat(40_001)],
    ["not text", 42],
  ])("refuses text that is %s", async (_name, text) => {
    const t = setup();
    const res = await t.call({ action: "importPreview", text });
    expect(res.status).toBe(400);
    expect(t.importer).not.toHaveBeenCalled();
  });

  it("answers 503 with AI off and counts nothing", async () => {
    const t = setup({ ai: { enabled: false, cap: 30 } });
    expect((await preview(t.call)).status).toBe(503);
    expect(usage(t.repo)).toBeUndefined();
  });

  it("counts one draft before the call and leaves the CV version alone", async () => {
    let seen;
    const importer = vi.fn(async () => {
      seen = usage(t.repo)?.count;
      return structuredClone(PROPOSAL);
    });
    const t = setup({ importer });
    const before = (await t.repo.read()).version;
    expect((await preview(t.call)).status).toBe(200);
    expect(seen).toBe(1);
    expect((await t.repo.read()).version).toBe(before);
  });

  describe("when the AI leaves out the name", () => {
    const nameless = (name = "") =>
      vi.fn(async () => {
        const p = structuredClone(PROPOSAL);
        p.header.name = name;
        return p;
      });
    const withFirstLine = (line) => [line, ...CV_TEXT.split("\n").slice(1)].join("\n");

    it("takes the name from the CV's first line, so the profile can be added", async () => {
      const t = setup({ importer: nameless() });
      const body = await previewed(t);
      expect(body.header.name).toBe("Ama Mensah");
      const res = await t.call(applyBody(body));
      expect(res.body.profileFilled).toEqual(expect.arrayContaining(["name", "awards", "skills"]));
    });

    it("writes a capitalised name the usual way", async () => {
      const t = setup({ importer: nameless() });
      const res = await t.call({ action: "importPreview", text: withFirstLine("AMA  MENSAH") });
      expect(res.body.header.name).toBe("Ama Mensah");
    });

    it.each([
      ["a heading", "Curriculum Vitae"],
      ["a phone number", "+233 20 000 0000"],
      ["a sentence", "Software engineer building apps for clinics, schools and shops"],
      ["one word", "Resume"],
      ["a job title", "Software Engineer"],
      ["a capitalised heading", "WORK EXPERIENCE"],
      ["a section heading", "Professional Summary"],
      ["a CV title with the name", "Curriculum Vitae of Ama Mensah"],
    ])("leaves it empty when the first line is %s", async (_kind, line) => {
      const t = setup({ importer: nameless() });
      const res = await t.call({ action: "importPreview", text: withFirstLine(line) });
      expect(res.body.header.name).toBe("");
    });

    it.each([
      ["an accent stored apart from its letter", "Jose\u0301 Mensah", "José Mensah"],
      ["initials in capitals", "J.R. MENSAH", "J.R. Mensah"],
    ])("reads a name with %s", async (_kind, line, name) => {
      const t = setup({ importer: nameless() });
      const res = await t.call({ action: "importPreview", text: withFirstLine(line) });
      expect(res.body.header.name).toBe(name);
    });

    it("keeps the AI's name when it gave one", async () => {
      const t = setup({ importer: nameless("Ama K. Mensah") });
      expect((await previewed(t)).header.name).toBe("Ama K. Mensah");
    });
  });

  it("puts back the CV's own points when the AI drops some", async () => {
    const text = CV_TEXT.replace(
      "Built the scheduling app for clinics across the region, with reminders and payments.",
      "• Built the scheduling app for clinics across the region.\n• Added reminders and payments.",
    );
    const t = setup();
    const res = await t.call({ action: "importPreview", text });
    const job = res.body.items.find((i) => i.section === "experience");
    expect(job.text.bullets).toEqual([
      "Built the scheduling app for clinics across the region.",
      "Added reminders and payments.",
    ]);
  });

  it("refuses at the cap without calling the AI", async () => {
    const t = setup({ ai: { enabled: true, cap: 1, model: "m" } });
    await preview(t.call);
    const res = await preview(t.call);
    expect(res.status).toBe(429);
    expect(t.importer).toHaveBeenCalledTimes(1);
  });

  it("sends no contact lines, returns them itself, matches items and stores nothing", async () => {
    const t = setup();
    const body = await previewed(t);
    const sent = t.importer.mock.calls[0][0];
    expect(sent).not.toMatch(/233|ama\.mensah@|github/);
    expect(body.header).toEqual({
      name: "Ama Mensah",
      title: "Software Engineer",
      lines: ["Kumasi, Ghana", "+233 20 000 0000", "ama.mensah@example.com"],
      links: [{ label: "GitHub", url: "https://github.com/ama-m" }],
    });
    const byTitle = Object.fromEntries(
      body.items.map((i) => [i.fields.org ?? i.fields.title, i.match?.entryId ?? null]),
    );
    expect(byTitle).toEqual({
      "Coastal University": null,
      "Brightpath Software": "entry.experience.j1",
      "Clinic Scheduler": "entry.projects.p1",
      "Brand New Tool": null,
    });
    expect(body.skills).toEqual(PROPOSAL.skills);
    expect(entries(t.repo)).toEqual([]);
    expect(t.repo.docs.has("profile")).toBe(false);
  });

  it("fills only empty profile fields and lists", async () => {
    const t = setup();
    await t.call({ action: "saveProfile", profile: { header: { name: "Ama A. Mensah" } } });
    const p = await previewed(t);
    const res = await t.call(applyBody(p));
    expect(res.status).toBe(200);
    const profile = t.repo.docs.get("profile");
    expect(profile.header.name).toBe("Ama A. Mensah");
    expect(profile.header.title).toBe("Software Engineer");
    expect(profile.header.lines).toEqual(p.header.lines);
    expect(profile.skills).toMatchObject([{ label: "Languages", items: "TypeScript, Python" }]);
    expect(profile.skills[0].id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(res.body.profileFilled).toEqual(
      expect.arrayContaining(["title", "lines", "links", "awards", "skills"]),
    );
    expect(res.body.profileFilled).not.toContain("name");
  });

  it("puts the CV's own text on matched and new items as written, and adds new items", async () => {
    const t = setup();
    const res = await t.call(applyBody(await previewed(t)));
    expect(res.body).toMatchObject({ added: 2, kept: 3 });
    expect(t.repo.docs.get("entry.projects.p1")).toMatchObject({
      source: { collection: "projects", id: "p1" },
      approved: {
        roleLine: "Personal project | Web app",
        bullets: ["Built a booking flow."],
        approvedAt: NOW.toISOString(),
      },
      draft: null,
    });
    // Her own words, so nothing marks them as the AI's.
    expect(t.repo.docs.get("entry.projects.p1").approved).not.toHaveProperty("by");
    expect(t.repo.docs.get("entry.experience.j1").approved.bullets).toEqual([
      "Built the scheduling app.",
    ]);
    const added = entries(t.repo).filter((e) => !e.source);
    expect(added.map((e) => [e.section, e.fields])).toEqual(
      expect.arrayContaining([
        ["education", { org: "Coastal University", subtitle: "BSc" }],
        ["projects", { title: "Brand New Tool" }],
      ]),
    );
    expect(added.find((e) => e.section === "education").approved).toBeNull();
    expect(added.every((e) => /^entry\.(education|projects)\.cv-/.test(e.id))).toBe(true);
  });

  it("replaces automatic AI text with the CV's own, but not text she approved", async () => {
    const t = setup();
    await t.call({ action: "writeWithAi", id: "entry.projects.p1" });
    expect(t.repo.docs.get("entry.projects.p1").approved.by).toBe("ai");
    const res = await t.call(applyBody(await previewed(t)));
    expect(t.repo.docs.get("entry.projects.p1").approved).toMatchObject({
      roleLine: "Personal project | Web app",
      bullets: ["Built a booking flow."],
    });
    expect(t.repo.docs.get("entry.projects.p1").approved).not.toHaveProperty("by");
    expect(res.body.kept).toBe(3);
  });

  it("keeps a role line without points as a draft", async () => {
    const importer = vi.fn(async () => {
      const p = structuredClone(PROPOSAL);
      p.projects = [
        { fields: { title: "Brand New Tool" }, text: { roleLine: "Solo | CLI", bullets: [] } },
      ];
      return p;
    });
    const t = setup({ importer });
    await t.call(applyBody(await previewed(t)));
    const tool = entries(t.repo).find((e) => e.fields?.title === "Brand New Tool");
    expect(tool.approved).toBeNull();
    expect(tool.draft).toMatchObject({ roleLine: "Solo | CLI", bullets: [] });
  });

  describe("as the CV has it", () => {
    const withJobs = (jobs) =>
      vi.fn(async () => ({ ...structuredClone(PROPOSAL), experience: jobs }));
    const job = (org, fields = {}) => ({
      fields: { org, ...fields },
      text: { roleLine: "", bullets: [`Worked at ${org}.`] },
    });

    it("hides site items the CV leaves out; ones added later still show as new", async () => {
      const OLD_JOB = { ...JOB, $id: "j2", company: "Old Co", role: "Intern" };
      const CERT = { $id: "c1", $createdAt: "2025-01-01T00:00:00.000Z", title: "Cloud Badge" };
      const t = setup({ site: { journey: [JOB, OLD_JOB], certifications: [CERT] } });
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j2")).toMatchObject({
        show: false,
        source: { collection: "journey", id: "j2" },
      });
      // The import found no certifications, so that section is left as it was.
      expect(t.repo.docs.has("entry.certifications.c1")).toBe(false);
      const body = (await t.call({ action: "load" })).body;
      expect(body.sections.experience).toEqual(
        expect.arrayContaining([{ id: "entry.experience.j2", show: false, orphan: false }]),
      );
    });

    it("shows an imported item an earlier import or she had hidden", async () => {
      const t = setup();
      await t.call(applyBody(await previewed(t)));
      await t.call({ action: "setShown", id: "entry.experience.j1", show: false });
      expect(t.repo.docs.get("entry.experience.j1").show).toBe(false);
      t.later();
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j1").show).toBe(true);
    });

    it("hides an item already on the CV that the new import leaves out", async () => {
      const t = setup();
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j1").show).toBe(true);
      t.importer.mockImplementation(async () => ({
        ...structuredClone(PROPOSAL),
        experience: [job("Acme Ltd")],
      }));
      t.later();
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j1").show).toBe(false);
    });

    it("drops CV details an earlier import gave that the new one doesn't", async () => {
      const t = setup({
        importer: withJobs([job("Brightpath Software", { location: "Kumasi", period: "2025" })]),
      });
      await t.call(applyBody(await previewed(t)));
      t.importer.mockImplementation(async () => ({
        ...structuredClone(PROPOSAL),
        experience: [job("Brightpath Software", { period: "2026" })],
      }));
      t.later();
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j1").fields).toEqual({
        org: "Brightpath Software",
        period: "2026",
      });
    });

    it("uses the CV's dates and title for an item also on the site", async () => {
      const importer = withJobs([
        job("Brightpath Software", { title: "Frontend Engineer", period: "Nov 2025 – Oct 2026" }),
      ]);
      const t = setup({ importer });
      await t.call(applyBody(await previewed(t)));
      expect(t.repo.docs.get("entry.experience.j1").fields).toMatchObject({
        title: "Frontend Engineer",
        period: "Nov 2025 – Oct 2026",
      });
    });

    it.each([[["Acme Ltd", "Brightpath Software"]], [["Brightpath Software", "Acme Ltd"]]])(
      "puts each section in the CV's order: %j",
      async (orgs) => {
        // Imported once in the other order, then again as the CV has it now.
        const t = setup({ importer: withJobs([...orgs].reverse().map((o) => job(o))) });
        await t.call(applyBody(await previewed(t)));
        t.importer.mockImplementation(async () => ({
          ...structuredClone(PROPOSAL),
          experience: orgs.map((o) => job(o)),
        }));
        t.later();
        await t.call(applyBody(await previewed(t)));
        const order = (org) =>
          entries(t.repo).find(
            (e) =>
              e.section === "experience" &&
              (e.fields?.org === org ||
                (org === "Brightpath Software" && e.id === "entry.experience.j1")),
          ).order;
        expect(order(orgs[0])).toBeLessThan(order(orgs[1]));
      },
    );
  });

  it("replaces a draft waiting for approval with the CV's own text", async () => {
    const t = setup();
    await t.call({ action: "draft", id: "entry.projects.p1" });
    expect(t.repo.docs.get("entry.projects.p1").draft).toBeTruthy();
    await t.call(applyBody(await previewed(t)));
    expect(t.repo.docs.get("entry.projects.p1")).toMatchObject({
      approved: { roleLine: "Personal project | Web app", bullets: ["Built a booking flow."] },
      draft: null,
    });
  });

  it("refuses to approve or discard a draft on a section without text", async () => {
    const t = setup();
    for (const action of ["approveDraft", "discardDraft"]) {
      const res = await t.call({
        action,
        id: "entry.education.e1",
        roleLine: "",
        bullets: ["B"],
      });
      expect(res.status).toBe(400);
    }
  });

  it("adds the items and skips the profile when the import has no name", async () => {
    const t = setup();
    const body = applyBody(await previewed(t));
    const res = await t.call({ ...body, header: { name: "", title: "", lines: [], links: [] } });
    expect(res.status).toBe(200);
    expect(res.body.profileFilled).toEqual([]);
    expect(t.repo.docs.has("profile")).toBe(false);
    expect(entries(t.repo).length).toBeGreaterThan(0);
  });

  it("refuses a header link that isn't https or mailto, and writes nothing", async () => {
    const t = setup();
    const body = applyBody(await previewed(t));
    for (const url of ["javascript:alert(1)", "http://example.com"]) {
      const res = await t.call({
        ...body,
        header: { ...body.header, links: [{ label: "Site", url }] },
      });
      expect(res.status).toBe(400);
    }
    expect(entries(t.repo)).toEqual([]);
    expect(t.repo.docs.has("profile")).toBe(false);
  });

  it("passes on the AI's failure, keeps the count and stores nothing else", async () => {
    const importer = vi.fn(async () => {
      throw new HttpError(502, "The AI's answer couldn't be used. Try again.");
    });
    const t = setup({ importer });
    const res = await preview(t.call);
    expect(res.status).toBe(502);
    expect(usage(t.repo).count).toBe(1);
    expect(entries(t.repo)).toEqual([]);
  });

  it("leaves approved text alone", async () => {
    const t = setup();
    await t.call({ action: "draft", id: "entry.projects.p1" });
    await t.call({
      action: "approveDraft",
      id: "entry.projects.p1",
      roleLine: "Mine | Web app",
      bullets: ["My words."],
    });
    await t.call(applyBody(await previewed(t)));
    expect(t.repo.docs.get("entry.projects.p1")).toMatchObject({
      approved: { roleLine: "Mine | Web app" },
      draft: null,
    });
  });

  it("a second import adds nothing new", async () => {
    const t = setup();
    const body = applyBody(await previewed(t));
    await t.call(body);
    const first = entries(t.repo).map((e) => [e.id, e.approved?.approvedAt ?? null]);
    t.later();
    const res = await t.call(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ added: 0, kept: 0 });
    expect(entries(t.repo).map((e) => [e.id, e.approved?.approvedAt ?? null])).toEqual(first);
  });

  it("apply from a stale screen writes nothing", async () => {
    const t = setup();
    const p = await previewed(t);
    const version = (await t.repo.read()).version;
    await t.call({ action: "saveProfile", profile: { header: { name: "Other" } } });
    const res = await t.call({ ...applyBody(p), version });
    expect(res.status).toBe(409);
    expect(entries(t.repo)).toEqual([]);
  });

  it("ignores a match sent by the browser", async () => {
    const t = setup();
    const res = await t.call({
      action: "importApply",
      items: [
        {
          section: "projects",
          fields: { title: "Brand New Tool" },
          text: null,
          match: { entryId: "entry.projects.p1" },
        },
      ],
    });
    expect(res.status).toBe(200);
    // Not linked to the tool: the site project stays as it was, only kept off the CV.
    expect(t.repo.docs.get("entry.projects.p1")).toMatchObject({ show: false, fields: {} });
    expect(entries(t.repo).find((e) => e.fields?.title === "Brand New Tool").source).toBeNull();
  });

  it("refuses more than 90 writes at once", async () => {
    const t = setup();
    const items = Array.from({ length: 91 }, (_, i) => ({
      section: "certifications",
      fields: { title: `Cert ${i}` },
      text: null,
    }));
    const res = await t.call({ action: "importApply", items });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("That's too much to add at once. Untick some items and try again.");
    expect(entries(t.repo)).toEqual([]);
  });

  it("checks every item like a hand-made entry", async () => {
    const t = setup();
    const res = await t.call({
      action: "importApply",
      items: [
        { section: "projects", fields: { title: "P" }, text: { bullets: ["x".repeat(301)] } },
      ],
    });
    expect(res.status).toBe(400);
  });
});

describe("Publishing", () => {
  const stubRender = vi.fn(async () => ({ pdf: Buffer.from("%PDF-stub"), pages: 2, warnings: [] }));
  const withProfile = async (t) => t.call({ action: "saveProfile", profile: PROFILE });
  const versions = async (t) => (await t.call({ action: "load" })).body.publish?.versions ?? [];

  it("publishes by hand and load shows the version and the public link", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    const res = await t.call({ action: "publish" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "published", version: 1 });
    const { publish } = (await t.call({ action: "load" })).body;
    expect(publish).toMatchObject({ current: 1, synced: 1, latestUrl: t.store.latestUrl });
    expect(publish.versions).toHaveLength(1);
  });

  it("rebuilds after a change once published, named by what changed", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    expect(
      (await t.call({ action: "setShown", id: "entry.experience.j1", show: false })).status,
    ).toBe(200);
    const list = await versions(t);
    expect(list[0]).toMatchObject({ version: 2, trigger: "Showed or hid an item" });
  });

  it("writes nothing to Blob before the first publish", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "setShown", id: "entry.experience.j1", show: false });
    expect(t.store.archive.size).toBe(0);
    expect((await t.call({ action: "load" })).body.publish).toBeNull();
  });

  it("keeps the save when the public file can't be written, and says it's behind", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    t.store.failLatest = true;
    const res = await t.call({
      action: "saveProfile",
      profile: { ...PROFILE, header: { ...PROFILE.header, title: "Lead Engineer" } },
    });
    expect(res.status).toBe(200);
    expect((await t.call({ action: "load" })).body.publish.behind).toBeTruthy();
  });

  it("refuses rolling back the live version and opening a missing one", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    expect((await t.call({ action: "rollback", number: 1 })).status).toBe(400);
    expect((await t.call({ action: "openVersion", number: 9 })).status).toBe(404);
    const open = await t.call({ action: "openVersion", number: 1 });
    expect(open.status).toBe(200);
    expect(open.body.url).toContain("v0001-");
  });

  it("Update it now puts the live version out and clears behind", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    t.store.failLatest = true;
    await t.call({
      action: "saveProfile",
      profile: { ...PROFILE, header: { ...PROFILE.header, title: "Lead Engineer" } },
    });
    t.store.failLatest = false;
    const res = await t.call({ action: "updatePublic" });
    expect(res).toMatchObject({ status: 200, body: { status: "synced", version: 2 } });
    const { publish } = (await t.call({ action: "load" })).body;
    expect(publish).toMatchObject({ current: 2, synced: 2, behind: null });
  });

  it("rebuilds after every action that changes the PDF, and only those", async () => {
    const { AUTO_TRIGGERS } = await import("./index.js");
    expect(Object.keys(AUTO_TRIGGERS).sort()).toEqual(
      [
        "approveDraft",
        "deleteEntry",
        "importApply",
        "reorder",
        "saveEntry",
        "saveProfile",
        "setShown",
      ].sort(),
    );
  });

  it("refuses a version number that isn't a whole number from 1, and an on that isn't true or false", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    for (const number of [0, -1, 1.5, "1", undefined]) {
      expect((await t.call({ action: "rollback", number })).status).toBe(400);
      expect((await t.call({ action: "openVersion", number })).status).toBe(400);
    }
    expect((await t.call({ action: "setAutoUpdate", on: "yes" })).status).toBe(400);
  });

  it("rolls back through the handler and pauses", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    await t.call({
      action: "saveProfile",
      profile: { ...PROFILE, header: { ...PROFILE.header, title: "Lead Engineer" } },
    });
    expect(await t.call({ action: "rollback", number: 1 })).toMatchObject({
      status: 200,
      body: { version: 1 },
    });
    const { publish } = (await t.call({ action: "load" })).body;
    expect(publish).toMatchObject({ current: 1, synced: 1, paused: true });
    expect(t.store.latest.version).toBe(1);
  });

  it("a manual publish whose public write fails still publishes and says it's behind", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    t.store.failLatest = true;
    const res = await t.call({ action: "publish" });
    expect(res).toMatchObject({
      status: 200,
      body: { status: "published", version: 1, behind: true },
    });
    expect((await t.call({ action: "load" })).body.publish.behind).toBeTruthy();
  });

  it("refuses turning automatic updates on or off before publishing", async () => {
    const t = setup({ render: stubRender });
    expect((await t.call({ action: "setAutoUpdate", on: false })).status).toBe(409);
  });

  it("doesn't rebuild for drafting or discarding", async () => {
    const t = setup({ render: stubRender });
    await withProfile(t);
    await t.call({ action: "publish" });
    t.records.journey = [{ ...JOB, company: "Harbour Labs" }];
    await t.call({ action: "draft", id: "entry.projects.p1" });
    await t.call({ action: "discardDraft", id: "entry.projects.p1" });
    expect(await versions(t)).toHaveLength(1);
  });
});
