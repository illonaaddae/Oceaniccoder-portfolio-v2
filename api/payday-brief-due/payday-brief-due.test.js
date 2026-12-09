// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { createFakeFinanceRepo } from "../shared/finance/repo.js";

const { createHandler } = await import("./index.js");

const SECRET = "cron-secret-value";
const ON = { enabled: true, off: false, apiKey: "k", model: "gpt-test", cap: 3 };
const base = {
  scope: "me",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};
const profile = (payday) => ({
  ...base,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-01", amountMinor: 900000 }],
  payday,
  savingsSharePct: 10,
  emergencyMonths: 3,
  shortTermSharePct: 40,
  startTransportMinor: 60000,
  startUpkeepMinor: 150000,
  transportCategory: "Transport",
  rentFundId: "",
  shortTermFundId: "",
  longTermFundId: "",
});
const openai = () =>
  vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ split: "s", pots: [], learn: [], cedi: "c" }),
            },
          ],
        },
      ],
    }),
  }));

function setup({ docs = [profile(25)], config = ON, at = "2026-11-25T08:00:00.000Z" } = {}) {
  const repo = createFakeFinanceRepo(docs);
  const fetch = openai();
  let now = new Date(at);
  const handler = createHandler({
    repo: () => repo,
    config: () => config,
    fetch,
    now: () => now,
    secret: () => SECRET,
  });
  const call = async ({ key = SECRET, method = "POST" } = {}) => {
    const context = { log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } };
    await handler(context, { method, headers: key == null ? {} : { "x-cron-key": key } });
    return { status: context.res.status, body: JSON.parse(context.res.body) };
  };
  const briefs = async () => (await repo.read()).docs.filter((d) => d.kind === "brief");
  return { call, fetch, repo, briefs, setNow: (iso) => (now = new Date(iso)) };
}

describe("/api/payday-brief-due", () => {
  // Outside /api/finance*, which is admin-only: the daily job has no admin
  // session, only the cron key, which the function checks itself.
  it("is reachable by the daily job, not caught by the admin-only finance route", async () => {
    const { readFile } = await import("node:fs/promises");
    const config = JSON.parse(
      await readFile(new URL("../../public/staticwebapp.config.json", import.meta.url), "utf8"),
    );
    const caught = config.routes.some(
      (r) =>
        r.allowedRoles &&
        (r.route.endsWith("*")
          ? "/api/payday-brief-due".startsWith(r.route.slice(0, -1))
          : r.route === "/api/payday-brief-due"),
    );
    expect(caught).toBe(false);
  });

  it("refuses without the cron key, and off POST", async () => {
    const { call, fetch } = setup();
    expect((await call({ key: null })).status).toBe(401);
    expect((await call({ key: "wrong" })).status).toBe(401);
    expect((await call({ method: "GET" })).status).toBe(405);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("writes the month's brief on payday", async () => {
    const { call, briefs } = setup();
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ written: "brief-2026-11-1" });
    expect((await briefs())[0]).toMatchObject({ by: "payday", month: "2026-11" });
  });

  it("does nothing on another day, or when the month already has a brief", async () => {
    const other = setup({ at: "2026-11-24T08:00:00.000Z" });
    expect((await other.call()).body).toEqual({ skipped: "not payday" });
    expect(other.fetch).not.toHaveBeenCalled();

    const had = setup({
      docs: [
        profile(25),
        { ...base, id: "brief-2026-11-1", kind: "brief", month: "2026-11", split: "s" },
      ],
    });
    expect((await had.call()).body).toEqual({ skipped: "done" });
    expect(had.fetch).not.toHaveBeenCalled();
  });

  it("writes one brief when it runs twice on payday", async () => {
    const { call, briefs, fetch } = setup();
    const [a, b] = await Promise.all([call(), call()]);
    expect([a.body, b.body]).toContainEqual({ skipped: "done" });
    expect(await briefs()).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await call()).body).toEqual({ skipped: "done" });
  });

  it("runs on the 30th for a payday of 31 in a 30-day month", async () => {
    const { call } = setup({ docs: [profile(31)], at: "2026-11-30T08:00:00.000Z" });
    expect((await call()).body).toEqual({ written: "brief-2026-11-1" });
  });

  it("skips when the brief is off, there's no plan, or the month's briefs are used", async () => {
    const off = setup({ config: { ...ON, enabled: false, off: true } });
    expect((await off.call()).body).toEqual({ skipped: "off" });
    const none = setup({ docs: [] });
    expect((await none.call()).body).toEqual({ skipped: "no plan" });
    const used = setup({
      docs: [
        profile(25),
        { ...base, id: "brief-count-2026-11", kind: "brief-count", month: "2026-11", n: 3 },
      ],
    });
    expect((await used.call()).body).toEqual({ skipped: "cap" });
    expect(used.fetch).not.toHaveBeenCalled();
  });
});
