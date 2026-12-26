// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";

// vi.mock does not reach CommonJS require. index.js destructures getDatabase
// when it loads, so the spy goes on before index.js is required.
const require = createRequire(import.meta.url);
const cosmos = require("../shared/cosmos");
let database;
vi.spyOn(cosmos, "getDatabase").mockImplementation(() => database);
const autoPublisher = require("../shared/cv/publish");
// Every test here: no real Cosmos or Blob calls from the CV rebuild.
const refresh = vi.spyOn(autoPublisher, "refreshAfterSiteChange").mockResolvedValue(undefined);
const handler = require("./index.js");
const { createFakeCosmos } = require("../shared/fakeCosmos");

const principal = (p) => Buffer.from(JSON.stringify(p)).toString("base64");
const ADMIN = principal({ identityProvider: "github", userId: "gh-123", userRoles: ["admin"] });
const JSON_TYPE = { "content-type": "application/json" };

/**
 * A container holding `rows`. Write failures come from plain throwing
 * functions, not rejected vi.fn mocks, which vitest 1.6 reports as unhandled.
 */
function fakeContainer(rows, { replaceError, createError } = {}) {
  const writes = { created: [], replaced: [], deleted: [] };
  const container = {
    items: {
      query: (spec) => ({
        fetchAll: async () => {
          const id = spec.parameters.find((p) => p.name === "@id")?.value;
          return { resources: id === undefined ? rows : rows.filter((r) => r.id === id) };
        },
      }),
      create: async (doc) => {
        if (createError) throw createError;
        writes.created.push(doc);
        return { resource: { ...doc, _etag: "etag-new" } };
      },
    },
    item: (id, partitionKey) => ({
      replace: async (doc, options) => {
        if (replaceError) throw replaceError;
        writes.replaced.push({ id, partitionKey, doc, options });
        return { resource: doc };
      },
      delete: async () => {
        writes.deleted.push({ id, partitionKey });
        return {};
      },
    }),
  };
  return { container, writes };
}

function useContainer(rows, errors) {
  const fake = fakeContainer(rows, errors);
  database = { container: () => fake.container };
  return fake.writes;
}

async function call(
  method,
  { collection, id, headers = { "x-ms-client-principal": ADMIN }, ...rest } = {},
) {
  const context = { bindingData: { collection, id }, log: { error: vi.fn(), warn: vi.fn() } };
  await handler(context, { method, headers, query: {}, ...rest });
  const { status, body } = context.res;
  return { status, body: body ? JSON.parse(body) : undefined };
}

const project = {
  id: "p1",
  title: "Shop",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  _etag: "etag-1",
};

describe("/api/manage", () => {
  const saved = {};
  beforeEach(() => {
    saved.ids = process.env.ADMIN_USER_IDS;
    process.env.ADMIN_USER_IDS = "gh-123";
    useContainer([project]);
  });
  afterEach(() => {
    for (const [key, name] of [["ids", "ADMIN_USER_IDS"]]) {
      if (saved[key] === undefined) delete process.env[name];
      else process.env[name] = saved[key];
    }
  });

  describe("access", () => {
    it("refuses a request with no session", async () => {
      expect((await call("GET", { collection: "projects", headers: {} })).status).toBe(401);
    });

    it("refuses a signed-in user whose id isn't in ADMIN_USER_IDS, even claiming the role", async () => {
      const other = principal({
        identityProvider: "github",
        userId: "gh-999",
        userRoles: ["admin"],
      });
      const r = await call("GET", {
        collection: "projects",
        headers: { "x-ms-client-principal": other },
      });
      expect(r).toMatchObject({
        status: 403,
        body: { error: "This account isn't the site admin." },
      });
    });

    it("refuses the admin's cross-site request", async () => {
      const r = await call("GET", {
        collection: "projects",
        headers: { "x-ms-client-principal": ADMIN, "sec-fetch-site": "cross-site" },
      });
      expect(r.status).toBe(403);
    });
  });

  describe("routing", () => {
    it.each(["nope", "analytics", "constructor"])("returns 404 for collection %s", async (name) => {
      expect((await call("GET", { collection: name })).status).toBe(404);
    });

    it("refuses to delete a payment and leaves it in place", async () => {
      const writes = useContainer([{ id: "pay1", _etag: "e" }]);
      const r = await call("DELETE", { collection: "payments", id: "pay1" });
      expect(r.status).toBe(405);
      expect(writes.deleted).toEqual([]);
    });

    it("refuses to change a payment and leaves it in place", async () => {
      const writes = useContainer([{ id: "pay1", _etag: "e" }]);
      const r = await call("PATCH", {
        collection: "payments",
        id: "pay1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { status: "success" },
      });
      expect(r.status).toBe(405);
      expect(writes.replaced).toEqual([]);
    });

    it("refuses to delete an invoice", async () => {
      const writes = useContainer([{ id: "inv1", _etag: "e" }]);
      const r = await call("DELETE", { collection: "invoices", id: "inv1" });
      expect(r.status).toBe(405);
      expect(writes.deleted).toEqual([]);
    });

    it("refuses to archive an invoice, which goes through /api/quote-admin", async () => {
      const writes = useContainer([{ id: "inv1", status: "paid", _etag: "e" }]);
      const r = await call("PATCH", {
        collection: "invoices",
        id: "inv1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { archivedAt: "2026-10-17T00:00:00.000Z" },
      });
      expect(r.status).toBe(405);
      expect(writes.replaced).toEqual([]);
    });

    it("still edits an invoice", async () => {
      const writes = useContainer([{ id: "inv1", status: "sent", _etag: "e" }]);
      const r = await call("PATCH", {
        collection: "invoices",
        id: "inv1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { status: "paid" },
      });
      expect(r).toMatchObject({ status: 200, body: { status: "paid" } });
      expect(writes.replaced).toHaveLength(1);
    });

    it("refuses to change an invoice's number", async () => {
      const writes = useContainer([
        { id: "inv1", invoiceNumber: "INV-2026-0008", status: "sent", _etag: "e" },
      ]);
      const r = await call("PATCH", {
        collection: "invoices",
        id: "inv1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { invoiceNumber: "INV-2026-0001" },
      });
      expect(r.status).toBe(400);
      expect(writes.replaced).toEqual([]);
    });

    it("accepts a PATCH that repeats the same invoice number", async () => {
      const writes = useContainer([
        { id: "inv1", invoiceNumber: "INV-2026-0008", status: "sent", _etag: "e" },
      ]);
      const r = await call("PATCH", {
        collection: "invoices",
        id: "inv1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { invoiceNumber: "INV-2026-0008", status: "paid" },
      });
      expect(r.status).toBe(200);
      expect(writes.replaced).toHaveLength(1);
    });

    it("refuses a PATCH that isn't JSON", async () => {
      const writes = useContainer([project]);
      const r = await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: { "x-ms-client-principal": ADMIN, "content-type": "text/plain" },
        body: { title: "x" },
      });
      expect(r.status).toBe(415);
      expect(writes.replaced).toEqual([]);
    });

    it("refuses a POST that isn't JSON before it reaches the handler's own check", async () => {
      const writes = useContainer([]);
      const r = await call("POST", {
        collection: "projects",
        headers: { "x-ms-client-principal": ADMIN, "content-type": "text/plain" },
        body: { title: "x" },
      });
      // requireAdmin's CSRF check refuses a non-JSON POST first.
      expect(r.status).toBe(403);
      expect(writes.created).toEqual([]);
    });

    it("returns 404 for a missing id", async () => {
      expect((await call("GET", { collection: "projects", id: "gone" })).status).toBe(404);
    });
  });

  describe("reads", () => {
    it("lists every row in the Appwrite shape", async () => {
      useContainer([project, { ...project, id: "p2", title: "Blog" }]);
      const r = await call("GET", { collection: "projects" });
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(2);
      expect(r.body.documents[0]).toEqual({
        $id: "p1",
        $createdAt: project.createdAt,
        $updatedAt: project.updatedAt,
        $etag: "etag-1",
        title: "Shop",
      });
    });

    it("returns one row by id", async () => {
      const r = await call("GET", { collection: "projects", id: "p1" });
      expect(r).toMatchObject({ status: 200, body: { $id: "p1", title: "Shop" } });
    });
  });

  describe("writes", () => {
    it("creates a row with a server-assigned id, ignoring the one sent", async () => {
      const writes = useContainer([]);
      const r = await call("POST", {
        collection: "projects",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { $id: "mine", id: "mine", title: "New" },
      });
      expect(r.status).toBe(201);
      expect(r.body.title).toBe("New");
      expect(r.body.$id).toMatch(/^[0-9a-f]{20}$/);
      expect(writes.created[0].id).toBe(r.body.$id);
    });

    it("merges a PATCH and replaces only if the row is unchanged", async () => {
      const writes = useContainer([project]);
      const r = await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { title: "Renamed" },
      });
      expect(r).toMatchObject({ status: 200, body: { $id: "p1", title: "Renamed" } });
      expect(writes.replaced[0].options).toEqual({
        accessCondition: { type: "IfMatch", condition: "etag-1" },
      });
    });

    it("refuses to move a row to another partition", async () => {
      const video = { id: "v1", projectId: "p1", _etag: "e" };
      const writes = useContainer([video]);
      const r = await call("PATCH", {
        collection: "project_videos",
        id: "v1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { projectId: "p2" },
      });
      expect(r).toMatchObject({ status: 400, body: { error: "projectId can't be changed" } });
      expect(writes.replaced).toEqual([]);
    });

    it("reports a concurrent edit (Cosmos 412) as a 409", async () => {
      useContainer([project], {
        replaceError: Object.assign(new Error("precondition"), { code: 412 }),
      });
      const r = await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { title: "Renamed" },
      });
      expect(r).toMatchObject({
        status: 409,
        body: { error: expect.stringMatching(/changed meanwhile/) },
      });
    });

    it("reports a duplicate (Cosmos 409) as a 409", async () => {
      useContainer([], { createError: Object.assign(new Error("conflict"), { code: 409 }) });
      const r = await call("POST", {
        collection: "projects",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { title: "New" },
      });
      expect(r).toMatchObject({ status: 409, body: { error: expect.stringMatching(/duplicate/) } });
    });

    it("deletes a row from its partition", async () => {
      const writes = useContainer([project]);
      expect((await call("DELETE", { collection: "projects", id: "p1" })).status).toBe(204);
      expect(writes.deleted).toEqual([{ id: "p1", partitionKey: "p1" }]);
    });
  });
  describe("public CV rebuild", () => {
    const json = { "x-ms-client-principal": ADMIN, ...JSON_TYPE };
    beforeEach(() => refresh.mockReset().mockResolvedValue(undefined));

    it("runs after adding, editing and deleting a project, named by what changed", async () => {
      useContainer([project]);
      await call("POST", { collection: "projects", headers: json, body: { title: "New" } });
      await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: json,
        body: { title: "R" },
      });
      await call("DELETE", { collection: "projects", id: "p1" });
      expect(refresh.mock.calls.map((c) => c[0])).toEqual([
        "Added a project",
        "Edited a project",
        "Deleted a project",
      ]);
    });

    it("asks for the saved project's CV text, but not on delete", async () => {
      useContainer([project]);
      await call("POST", { collection: "projects", headers: json, body: { title: "New" } });
      await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: json,
        body: { title: "R" },
      });
      await call("DELETE", { collection: "projects", id: "p1" });
      const [added, edited, deleted] = refresh.mock.calls.map((c) => c[2]);
      expect(added).toEqual({ projectId: expect.any(String) });
      expect(added.projectId).not.toBe("p1");
      expect(edited).toEqual({ projectId: "p1" });
      expect(deleted).toBeUndefined();
    });

    it("a case study save writes its project's CV text, named as a project edit", async () => {
      const study = { id: "c1", projectId: "p1", challenge: "Queues.", _etag: "e" };
      useContainer([study]);
      await call("POST", {
        collection: "project_case_studies",
        headers: json,
        body: { projectId: "p2", challenge: "Paper." },
      });
      await call("PATCH", {
        collection: "project_case_studies",
        id: "c1",
        headers: json,
        body: { challenge: "Long queues." },
      });
      await call("DELETE", { collection: "project_case_studies", id: "c1" });
      // Deleting a case study asks for no text: deleting a project deletes
      // its case study first, and the project is about to go.
      expect(refresh.mock.calls).toEqual([
        ["Edited a project", expect.anything(), { projectId: "p2" }],
        ["Edited a project", expect.anything(), { projectId: "p1" }],
        ["Edited a project", expect.anything()],
      ]);
    });

    it("leaves the text to the case study save that follows a project save", async () => {
      useContainer([project]);
      const later = { cvText: "later" };
      await call("POST", {
        collection: "projects",
        headers: json,
        body: { title: "N" },
        query: later,
      });
      await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: json,
        body: { title: "R" },
        query: later,
      });
      expect(refresh.mock.calls.map((c) => c.length)).toEqual([2, 2]);
    });

    it("gives jobs, degrees and certificates no project", async () => {
      useContainer([project]);
      await call("PATCH", { collection: "journey", id: "p1", headers: json, body: { title: "R" } });
      expect(refresh.mock.calls[0][2]).toBeUndefined();
    });

    it("names jobs, degrees and certificates", async () => {
      useContainer([project]);
      for (const collection of ["journey", "education", "certifications"]) {
        await call("PATCH", { collection, id: "p1", headers: json, body: { title: "R" } });
      }
      expect(refresh.mock.calls.map((c) => c[0])).toEqual([
        "Edited a job",
        "Edited a degree",
        "Edited a certificate",
      ]);
    });

    it("doesn't run for collections the CV doesn't show", async () => {
      useContainer([{ id: "i1", invoiceNumber: "INV-1", _etag: "e" }]);
      const r = await call("PATCH", {
        collection: "invoices",
        id: "i1",
        headers: json,
        body: { notes: "x" },
      });
      expect(r.status).toBe(200);
      expect(refresh).not.toHaveBeenCalled();
    });

    it("doesn't run when the write fails", async () => {
      useContainer([project], {
        replaceError: Object.assign(new Error("precondition"), { code: 412 }),
      });
      await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: json,
        body: { title: "R" },
      });
      expect(refresh).not.toHaveBeenCalled();
    });

    it("keeps the save when the rebuild fails", async () => {
      refresh.mockRejectedValueOnce(new Error("Blob down"));
      useContainer([project]);
      const r = await call("PATCH", {
        collection: "projects",
        id: "p1",
        headers: json,
        body: { title: "R" },
      });
      expect(r).toMatchObject({ status: 200, body: { title: "R" } });
    });
  });

  describe("invoice numbers", () => {
    const post = (body) =>
      call("POST", {
        collection: "invoices",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body,
      });

    let invoices;
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-25T12:00:00Z"));
      database = createFakeCosmos();
      invoices = database.container("invoices");
      invoices.seed({ id: "old", invoiceNumber: "INV-948213", status: "paid" });
    });
    afterEach(() => vi.useRealTimers());

    it("assigns the next number of the year and returns it, ignoring the one sent", async () => {
      invoices.seed({ id: "seven", invoiceNumber: "INV-2026-0007", status: "sent" });
      const r = await post({ invoiceNumber: "INV-123456", clientName: "Ama", status: "sent" });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ invoiceNumber: "INV-2026-0008", clientName: "Ama" });
      expect(invoices.docs.get(r.body.$id).invoiceNumber).toBe("INV-2026-0008");
    });

    it("starts at 0001 when the year has no numbered invoice yet", async () => {
      invoices.seed({ id: "last-year", invoiceNumber: "INV-2025-0031", status: "paid" });
      expect((await post({ clientName: "Ama" })).body.invoiceNumber).toBe("INV-2026-0001");
    });

    it("gives invoices created at once different numbers", async () => {
      const results = await Promise.all([post({}), post({}), post({})]);
      expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
      expect(results.map((r) => r.body.invoiceNumber).sort()).toEqual([
        "INV-2026-0001",
        "INV-2026-0002",
        "INV-2026-0003",
      ]);
    });

    it("answers 500 and writes nothing when no number can be reserved", async () => {
      const locks = database.container("locks");
      locks.hooks.beforeCreate = async () => {
        throw Object.assign(new Error("conflict"), { code: 409 });
      };
      const r = await post({ clientName: "Ama" });
      expect(r).toMatchObject({ status: 500, body: { error: "Couldn't complete that" } });
      expect(invoices.docs.size).toBe(1);
    });

    it("keeps an invoice's number on an edit", async () => {
      invoices.seed({ id: "inv1", invoiceNumber: "INV-948213", status: "sent" });
      const r = await call("PATCH", {
        collection: "invoices",
        id: "inv1",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { status: "sent", notes: "Updated" },
      });
      expect(r).toMatchObject({ status: 200, body: { invoiceNumber: "INV-948213" } });
    });

    it("leaves other collections' creates unnumbered", async () => {
      const r = await call("POST", {
        collection: "projects",
        headers: { "x-ms-client-principal": ADMIN, ...JSON_TYPE },
        body: { title: "New" },
      });
      expect(r.status).toBe(201);
      expect(r.body.invoiceNumber).toBeUndefined();
    });
  });

  describe("links page", () => {
    const json = { "x-ms-client-principal": ADMIN, ...JSON_TYPE };
    const value = (url) =>
      JSON.stringify({
        version: 1,
        bio: "",
        featuredId: null,
        sections: [
          {
            id: "s1",
            kind: "section",
            title: "Socials",
            visible: true,
            items: [{ id: "i1", title: "A", url, subtitle: "", size: "full", visible: true }],
          },
        ],
      });
    const row = { id: "s1", key: "links_page", value: value("/about"), _etag: "e" };
    const patch = (body) =>
      call("PATCH", { collection: "settings", id: "s1", headers: json, body });
    const post = (body) => call("POST", { collection: "settings", headers: json, body });

    it("refuses to save a hostile link", async () => {
      const writes = useContainer([row]);
      const r = await patch({ value: value("javascript:alert(1)") });
      expect(r).toMatchObject({ status: 400, body: { error: expect.stringMatching(/link/) } });
      expect(writes.replaced).toEqual([]);
    });

    it("saves a valid page", async () => {
      const writes = useContainer([row]);
      expect((await patch({ value: value("https://x.com") })).status).toBe(200);
      expect(writes.replaced).toHaveLength(1);
    });

    it("saves only the checked fields, with links trimmed", async () => {
      const writes = useContainer([row]);
      const page = JSON.parse(value("  https://x.com  "));
      page.sections.push({
        id: "b1",
        kind: "block",
        block: "blog",
        title: "Latest post",
        visible: true,
        items: [{ url: "javascript:alert(1)", visible: true }],
      });
      expect((await patch({ value: JSON.stringify(page) })).status).toBe(200);
      const saved = JSON.parse(writes.replaced[0].doc.value);
      expect(saved.sections[0].items[0].url).toBe("https://x.com");
      expect(saved.sections[1]).not.toHaveProperty("items");
    });

    it("checks a new row too", async () => {
      const writes = useContainer([]);
      const bad = await post({ key: "links_page", value: value("data:text/html,x") });
      expect(bad.status).toBe(400);
      expect(writes.created).toEqual([]);
      expect((await post({ key: "links_page", value: value("/about") })).status).toBe(201);
    });

    it.each([
      ["away from links_page", row, "other"],
      ["to links_page", { ...row, key: "other" }, "links_page"],
    ])("refuses to change a key %s", async (_, existing, key) => {
      const writes = useContainer([existing]);
      const r = await patch({ key });
      expect(r).toMatchObject({ status: 400, body: { error: "key can't be changed" } });
      expect(writes.replaced).toEqual([]);
    });

    it("refuses a second links page row", async () => {
      const writes = useContainer([{ id: "h1", key: "hero_roles", value: "[]" }, row]);
      const r = await post({ key: "links_page", value: value("/about") });
      expect(r).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already/) } });
      expect(writes.created).toEqual([]);
    });

    it("creates the first links page row next to other settings", async () => {
      const writes = useContainer([{ id: "h1", key: "hero_roles", value: "[]" }]);
      const r = await post({ key: "links_page", value: value("/about") });
      expect(r).toMatchObject({ status: 201, body: { $etag: "etag-new" } });
      expect(writes.created).toHaveLength(1);
    });

    it("replaces against the version the client read when it sends If-Match", async () => {
      const writes = useContainer([row]);
      const r = await call("PATCH", {
        collection: "settings",
        id: "s1",
        headers: { ...json, "if-match": '"client-etag"' },
        body: { value: value("/about") },
      });
      expect(r.status).toBe(200);
      expect(writes.replaced[0].options).toEqual({
        accessCondition: { type: "IfMatch", condition: '"client-etag"' },
      });
    });

    // "*" matches any version, so it would switch the conflict check off.
    it.each(["*", "client-etag", '"a b"', '""', `"${"x".repeat(65)}"`, 'W/"weak"'])(
      "checks against the row it read when If-Match is %j",
      async (ifMatch) => {
        const writes = useContainer([row]);
        const r = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: { ...json, "if-match": ifMatch },
          body: { value: value("/about") },
        });
        expect(r.status).toBe(200);
        expect(writes.replaced[0].options).toEqual({
          accessCondition: { type: "IfMatch", condition: "e" },
        });
      },
    );

    it("creates the links page under the fixed id links_page", async () => {
      const writes = useContainer([]);
      const r = await post({ key: "links_page", value: value("/about") });
      expect(r).toMatchObject({ status: 201, body: { $id: "links_page" } });
      expect(writes.created[0].id).toBe("links_page");
    });

    it("answers 409 when Cosmos refuses a racing second create", async () => {
      const taken = Object.assign(new Error("Entity with the specified id already exists"), {
        code: 409,
      });
      useContainer([], { createError: taken });
      const r = await post({ key: "links_page", value: value("/about") });
      expect(r).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already/) } });
    });

    describe("with a stored row", () => {
      let settings;
      const seeded = () => settings.seed({ id: "s1", key: "links_page", value: value("/about") });
      beforeEach(() => {
        database = createFakeCosmos();
        settings = database.container("settings");
      });

      it("answers 409 when the row changed after the client read it, and keeps the newer one", async () => {
        seeded();
        const read = await call("GET", { collection: "settings", id: "s1" });
        const first = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: { ...json, "if-match": read.body.$etag },
          body: { value: value("/brief") },
        });
        expect(first.status).toBe(200);
        expect(first.body.$etag).not.toBe(read.body.$etag);

        const stale = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: { ...json, "if-match": read.body.$etag },
          body: { value: value("/kind-words") },
        });
        expect(stale).toMatchObject({
          status: 409,
          body: { error: expect.stringMatching(/changed meanwhile/) },
        });
        const now = await call("GET", { collection: "settings", id: "s1" });
        expect(JSON.parse(now.body.value).sections[0].items[0].url).toBe("/brief");

        const fresh = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: { ...json, "if-match": first.body.$etag },
          body: { value: value("/kind-words") },
        });
        expect(fresh.status).toBe(200);
      });

      it("keeps saving without If-Match, as other tabs do", async () => {
        seeded();
        const r = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: json,
          body: { value: value("/brief") },
        });
        expect(r.status).toBe(200);
      });

      it("refuses a second links page row in a real container", async () => {
        seeded();
        const r = await post({ key: "links_page", value: value("/about") });
        expect(r.status).toBe(409);
      });

      it("keeps editing a row made earlier with a generated id", async () => {
        seeded();
        const read = await call("GET", { collection: "settings", id: "s1" });
        const r = await call("PATCH", {
          collection: "settings",
          id: "s1",
          headers: { ...json, "if-match": read.body.$etag },
          body: { value: value("/brief") },
        });
        expect(r.status).toBe(200);
        expect(r.body.$id).toBe("s1");
      });

      it("refuses a second create that slips past the lookup", async () => {
        // Two creates race: both looked before either wrote. Cosmos refuses the
        // second because both use the fixed id.
        settings.seed({ id: "links_page", key: "links_page-elsewhere", value: "{}" });
        const r = await post({ key: "links_page", value: value("/about") });
        expect(r).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already/) } });
      });
    });

    it("leaves other settings unchecked", async () => {
      useContainer([{ id: "s1", key: "hero_roles", value: "[]", _etag: "e" }]);
      expect((await patch({ value: "anything" })).status).toBe(200);
    });
  });
});
