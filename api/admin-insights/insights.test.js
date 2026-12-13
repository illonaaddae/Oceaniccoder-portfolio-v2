// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { createHandler, readEvents } = await import("./index.js");

const NOW = new Date("2026-12-13T12:00:00Z");
const ADMIN = async () => ({ user: { email: "admin" } });

/** A container whose queries answer from `rows` (events) and `first` (MIN day). */
function fakeContainer({ rows = [], first = "2026-11-01", fail = false } = {}) {
  return {
    items: {
      query: vi.fn((spec) => {
        if (fail) throw new Error("cosmos down");
        if (spec.query.includes("MIN(")) {
          const oldest = spec.parameters[0].value;
          return { fetchAll: async () => ({ resources: [first >= oldest ? first : undefined] }) };
        }
        let done = false;
        return {
          hasMoreResults: () => !done,
          fetchNext: async () => {
            done = true;
            const from = spec.parameters[0].value;
            const to = spec.parameters[1].value;
            return { resources: rows.filter((r) => r.day >= from && r.day <= to) };
          },
        };
      }),
    },
  };
}

function run(handler, query = {}, action = "traffic") {
  const context = { log: Object.assign(vi.fn(), { error: vi.fn(), warn: vi.fn() }) };
  return handler(context, { method: "GET", params: { action }, query, headers: {} }).then(() => ({
    status: context.res.status,
    body: JSON.parse(context.res.body),
  }));
}

describe("GET /api/admin-insights/traffic", () => {
  it("refuses anyone who isn't the admin", async () => {
    const h = createHandler({
      requireAdmin: async () => ({ status: 401, error: "Sign in to the dashboard and try again." }),
      container: () => fakeContainer(),
      now: () => NOW,
      env: {},
    });
    const res = await run(h);
    expect(res.status).toBe(401);
  });

  it("counts the last 7 days and the 7 before", async () => {
    const rows = [
      {
        type: "pv",
        day: "2026-12-12",
        ts: "2026-12-12T10:00:00Z",
        sid: "s1",
        vh: "A",
        path: "/",
        entry: true,
      },
      {
        type: "pv",
        day: "2026-12-03",
        ts: "2026-12-03T10:00:00Z",
        sid: "s0",
        vh: "Z",
        path: "/",
        entry: true,
      },
    ];
    const h = createHandler({
      requireAdmin: ADMIN,
      container: () => fakeContainer({ rows }),
      now: () => NOW,
      env: {},
    });
    const res = await run(h, { from: "2026-12-07", to: "2026-12-13" });
    expect(res.status).toBe(200);
    expect(res.body.totals.visitors).toBe(1);
    expect(res.body.compareTotals.visitors).toBe(1);
    expect(res.body.series).toHaveLength(7);
    expect(res.body.truncated).toBe(false);
  });

  it("says why a range is refused", async () => {
    const h = createHandler({
      requireAdmin: ADMIN,
      container: () => fakeContainer(),
      now: () => NOW,
      env: {},
    });
    const res = await run(h, { from: "2026-01-01" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/last 90 days/);
  });

  it("answers 503 when the database can't be read", async () => {
    const h = createHandler({
      requireAdmin: ADMIN,
      container: () => fakeContainer({ fail: true }),
      now: () => NOW,
      env: {},
    });
    const res = await run(h);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("Traffic data is unavailable right now.");
  });

  it("knows only the traffic action", async () => {
    const h = createHandler({
      requireAdmin: ADMIN,
      container: () => fakeContainer(),
      now: () => NOW,
      env: {},
    });
    expect((await run(h, {}, "rollup")).status).toBe(404);
  });

  it("looks for the first day only inside retention", async () => {
    const container = fakeContainer();
    const handler = createHandler({
      requireAdmin: ADMIN,
      container: () => container,
      now: () => NOW,
    });
    await run(handler);
    const minCall = container.items.query.mock.calls.find(([q]) => q.query.includes("MIN("));
    expect(minCall[0].parameters).toEqual([{ name: "@oldest", value: "2026-09-15" }]);
  });
});

describe("readEvents", () => {
  it("stops at the time budget and says the read was cut short", async () => {
    let t = 0;
    const clock = () => t;
    let pages = 0;
    const container = {
      items: {
        query: () => ({
          hasMoreResults: () => true,
          fetchNext: async () => {
            pages += 1;
            t += 15000;
            return { resources: [{ type: "pv", day: "2026-12-13" }] };
          },
        }),
      },
    };
    const out = await readEvents(container, "2026-12-01", "2026-12-13", clock);
    expect(out.truncated).toBe(true);
    expect(pages).toBe(2);
    expect(out.rows).toHaveLength(2);
  });

  it("reads newest day first, so the asked-for range is the last to lose rows", async () => {
    const query = vi.fn(() => ({ hasMoreResults: () => false, fetchNext: async () => ({}) }));
    await readEvents({ items: { query } }, "2026-12-01", "2026-12-13");
    expect(query.mock.calls[0][0].query).toMatch(/ORDER BY c\.day DESC$/);
  });
});
