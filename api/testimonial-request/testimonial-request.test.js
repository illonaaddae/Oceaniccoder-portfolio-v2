// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { createHandler, requestLink, dailyCap } = await import("./index.js");
const { buildRequestEmail } = await import("./email.js");

const NOW = new Date("2026-12-13T10:00:00Z");
const log = Object.assign(vi.fn(), { error: vi.fn(), warn: vi.fn() });

function setup({
  admin = true,
  env = {},
  sendOk = true,
  room = 1,
  received = new Map(),
  reserveFails = false,
} = {}) {
  const docs = [];
  const claims = new Set();
  const store = {
    list: vi.fn(async () => [...docs].sort((a, b) => b.sentAt.localeCompare(a.sentAt))),
    create: vi.fn(async (d) => void docs.push(d)),
    remove: vi.fn(async (id) => {
      const i = docs.findIndex((d) => d.id === id);
      if (i >= 0) docs.splice(i, 1);
      claims.delete(id);
    }),
    // Like Cosmos create: the first wins, any later create of the id fails.
    claim: vi.fn(async (id) => {
      if (claims.has(id)) return false;
      claims.add(id);
      return true;
    }),
  };
  const sendEmail = vi.fn(async () =>
    sendOk ? { ok: true, id: "e1" } : { ok: false, error: "Resend 500" },
  );
  const reserveDaily = vi.fn(async () => {
    if (reserveFails) throw new Error("timeout");
    return room;
  });
  let clock = NOW.getTime();
  const handler = createHandler({
    requireAdmin: async () =>
      admin ? { user: { email: "admin" } } : { status: 401, error: "Sign in" },
    store,
    received: vi.fn(async () => received),
    reserveDaily,
    sendEmail,
    now: () => new Date(clock),
    env: { SITE_URL: "https://example.test", ...env },
  });
  const call = async (method, body) => {
    const context = { log };
    await handler(context, { method, body, rawBody: body ? JSON.stringify(body) : "" });
    return { status: context.res.status, body: JSON.parse(context.res.body) };
  };
  return { call, docs, claims, store, sendEmail, reserveDaily, tick: (ms) => (clock += ms) };
}

const KOFI = { name: "Kofi Boateng", email: "kofi@example.com" };

describe("testimonial-request", () => {
  it("refuses anyone but the admin", async () => {
    const { call, sendEmail } = setup({ admin: false });
    expect((await call("POST", KOFI)).status).toBe(401);
    expect((await call("GET")).status).toBe(401);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("stores the request and emails them a Kind words link carrying its id", async () => {
    const { call, docs, sendEmail } = setup();
    const res = await call("POST", { ...KOFI, note: "Loved our sprint together." });
    expect(res.status).toBe(200);
    expect(res.body.request).toMatchObject({
      name: "Kofi Boateng",
      status: "sent",
      sentAt: NOW.toISOString(),
    });
    expect(res.body.request.scope).toBeUndefined();
    expect(docs).toHaveLength(1);
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe("kofi@example.com");
    expect(mail.html).toContain(
      `https://example.test/kind-words?r=${docs[0].id}&amp;name=Kofi+Boateng`,
    );
    expect(mail.text).toContain("Loved our sprint together.");
  });

  it("rejects a missing name, a bad email and an over-long note without sending", async () => {
    const { call, sendEmail, reserveDaily } = setup();
    expect((await call("POST", { email: "a@b.co" })).body.error).toBe("Add their name.");
    expect((await call("POST", { name: "A", email: "nope" })).status).toBe(400);
    expect((await call("POST", { ...KOFI, note: "x".repeat(1001) })).status).toBe(400);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(reserveDaily).not.toHaveBeenCalled();
  });

  it("sends once when the same address is asked twice within ten minutes", async () => {
    const { call, sendEmail, tick, reserveDaily } = setup();
    expect((await call("POST", KOFI)).status).toBe(200);
    const again = await call("POST", { ...KOFI, email: "KOFI@example.com" });
    expect(again.status).toBe(409);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(reserveDaily).toHaveBeenCalledTimes(1);
    tick(11 * 60 * 1000);
    expect((await call("POST", KOFI)).status).toBe(200);
  });

  it("sends once when two requests for one address arrive together", async () => {
    const { call, sendEmail } = setup();
    const results = await Promise.all([call("POST", KOFI), call("POST", KOFI)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("stops at the daily cap and fails closed when the counter can't be reached", async () => {
    const full = setup({ room: 0 });
    const res = await full.call("POST", KOFI);
    expect(res.status).toBe(429);
    expect(res.body.error).toContain("today's 10 requests");
    expect(full.sendEmail).not.toHaveBeenCalled();
    expect(full.docs).toHaveLength(0);

    const down = setup({ reserveFails: true });
    expect((await down.call("POST", KOFI)).status).toBe(503);
    expect(down.sendEmail).not.toHaveBeenCalled();
  });

  it("lets the claim go when a limit refuses, so asking again isn't a false repeat", async () => {
    const t = setup();
    t.reserveDaily.mockResolvedValueOnce(0);
    expect((await t.call("POST", KOFI)).status).toBe(429);
    expect(t.claims.size).toBe(0);
    t.reserveDaily.mockRejectedValueOnce(new Error("timeout"));
    expect((await t.call("POST", KOFI)).status).toBe(503);
    expect(t.claims.size).toBe(0);
    const res = await t.call("POST", KOFI);
    expect(res.status).toBe(200);
    expect(t.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("lets the claim go when the hourly limit refuses", async () => {
    const { call, claims } = setup();
    for (let i = 0; i < 10; i++) await call("POST", { name: `P${i}`, email: `p${i}@example.com` });
    expect((await call("POST", KOFI)).status).toBe(429);
    // Ten sent, ten claims held: the refused eleventh let its claim go.
    expect(claims.size).toBe(10);
  });

  it("allows ten an hour", async () => {
    const { call, sendEmail } = setup();
    for (let i = 0; i < 10; i++) {
      expect((await call("POST", { name: `P${i}`, email: `p${i}@example.com` })).status).toBe(200);
    }
    expect((await call("POST", { name: "P10", email: "p10@example.com" })).status).toBe(429);
    expect(sendEmail).toHaveBeenCalledTimes(10);
  });

  it("sends nothing while switched off, but still lists", async () => {
    const { call, sendEmail } = setup({ env: { TESTIMONIAL_REQUESTS: "Off" } });
    expect((await call("POST", KOFI)).status).toBe(503);
    expect(sendEmail).not.toHaveBeenCalled();
    const list = await call("GET");
    expect(list.status).toBe(200);
    expect(list.body.sending).toBe(false);
  });

  it("removes the request again when the email fails", async () => {
    const { call, docs, claims } = setup({ sendOk: false });
    const res = await call("POST", KOFI);
    expect(res.status).toBe(502);
    expect(res.body.error).toContain("Nothing was sent");
    expect(docs).toHaveLength(0);
    expect(claims.size).toBe(0);
  });

  it("marks a request received once a testimonial carries its id", async () => {
    const s = setup();
    await s.call("POST", KOFI);
    await s.call("POST", { name: "Ama", email: "ama@example.com" });
    const [kofi] = s.docs;
    const received = new Map([
      [kofi.id, { id: "t9", requestId: kofi.id, createdAt: "2026-12-14T09:00:00Z" }],
    ]);
    const withReceived = setup({ received });
    withReceived.store.list.mockResolvedValue(s.docs);
    const { body } = await withReceived.call("GET");
    const byName = Object.fromEntries(body.requests.map((r) => [r.name, r]));
    expect(byName["Kofi Boateng"]).toMatchObject({ status: "received", testimonialId: "t9" });
    expect(byName.Ama.status).toBe("sent");
  });
});

describe("helpers", () => {
  it("is admin-only on the platform too, not just in the function", async () => {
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
    expect(adminOnly("/api/testimonial-request")).toBe(true);
  });

  it("reads the daily cap, falling back to 10", () => {
    expect(dailyCap({})).toBe(10);
    expect(dailyCap({ TESTIMONIAL_REQUEST_DAILY_CAP: "25" })).toBe(25);
    expect(dailyCap({ TESTIMONIAL_REQUEST_DAILY_CAP: "0" })).toBe(10);
    expect(dailyCap({ TESTIMONIAL_REQUEST_DAILY_CAP: "lots" })).toBe(10);
  });

  it("builds the link on SITE_URL", () => {
    expect(requestLink("abc", "Ama O", { SITE_URL: "https://x.dev/" })).toBe(
      "https://x.dev/kind-words?r=abc&name=Ama+O",
    );
  });

  it("escapes their name and note in the email", () => {
    const e = buildRequestEmail({
      name: "<b>Kofi</b>",
      note: "<script>x</script>",
      link: "https://x.dev/kind-words?r=1",
    });
    expect(e.html).not.toContain("<script>");
    expect(e.html).not.toContain("<b>Kofi</b>");
    expect(e.subject).toBe("Would you write a few words about working with me?");
  });
});
