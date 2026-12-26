// @vitest-environment node
import { describe, it, expect } from "vitest";

const { parseRange, previousRange, summarise, buildTraffic, weekOf, BOT_PAGEVIEWS, CAP_MS } =
  await import("./traffic.js");

const pv = (day, sid, path, extra = {}) => ({
  type: "pv",
  day,
  ts: `${day}T10:00:${String(extra.sec ?? 0).padStart(2, "0")}Z`,
  sid,
  vh: extra.vh ?? `v-${sid}`,
  path,
  ...extra,
});
const leave = (day, sid, ms) => ({
  type: "leave",
  day,
  ts: `${day}T11:00:00Z`,
  sid,
  path: "/",
  ms,
});
const ev = (day, sid, name, prop) => ({ type: "ev", day, ts: `${day}T10:30:00Z`, sid, name, prop });

const R = (from, to) => ({
  from,
  to,
  days: Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1,
});

describe("parseRange", () => {
  it("defaults to the last 30 days", () => {
    expect(parseRange({}, "2026-12-13", 90)).toEqual({
      from: "2026-11-14",
      to: "2026-12-13",
      days: 30,
    });
  });
  it("refuses bad dates, the future, a reversed range and days past retention", () => {
    expect(parseRange({ from: "13/12/2026" }, "2026-12-13", 90).error).toMatch(/YYYY-MM-DD/);
    expect(parseRange({ to: "2026-12-14" }, "2026-12-13", 90).error).toMatch(/after today/);
    expect(parseRange({ from: "2026-12-10", to: "2026-12-01" }, "2026-12-13", 90).error).toMatch(
      /starts after/,
    );
    expect(parseRange({ from: "2026-09-01" }, "2026-12-13", 90).error).toMatch(/last 90 days/);
  });
  it("refuses days that don't exist and repeated parameters", () => {
    expect(parseRange({ from: "2026-02-31", to: "2026-03-02" }, "2026-12-13", 400).error).toMatch(
      /YYYY-MM-DD/,
    );
    expect(parseRange({ to: ["2026-12-01", "2026-12-02"] }, "2026-12-13", 90).error).toMatch(
      /YYYY-MM-DD/,
    );
  });
  it("gives the same length just before as the previous period", () => {
    expect(previousRange({ from: "2026-12-07", to: "2026-12-13", days: 7 })).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
      days: 7,
    });
  });
});

describe("summarise", () => {
  const events = [
    // s1: two pages, entered from LinkedIn on a phone; 40s + 20s on site
    pv("2026-12-12", "s1", "/", {
      entry: true,
      ref: "www.linkedin.com",
      ch: "social",
      dev: "mobile",
      br: "chrome",
      os: "android",
      cc: "GH",
      vh: "A",
    }),
    pv("2026-12-12", "s1", "/projects", { prevMs: 40000, sec: 5, vh: "A" }),
    leave("2026-12-12", "s1", 20000),
    // s2: one page, booked a call, so not a bounce; same visitor as s1
    pv("2026-12-12", "s2", "/brief", { entry: true, ch: "direct", dev: "desktop", vh: "A" }),
    ev("2026-12-12", "s2", "form_submit", "booking"),
    // s3: one page, nothing else: a bounce; next day
    pv("2026-12-13", "s3", "/", {
      entry: true,
      ch: "search",
      ref: "www.google.com",
      dev: "desktop",
      vh: "B",
    }),
  ];
  const out = summarise(events, R("2026-12-12", "2026-12-13"));

  it("counts page views, sessions, daily visitors, bounces and time on site", () => {
    expect(out.totals).toEqual({
      pageviews: 4,
      visitors: 2, // A on the 12th, B on the 13th
      sessions: 3,
      bounceRate: 1 / 3,
      avgDurationMs: 60000, // only s1 has time
      pagesPerSession: 4 / 3,
    });
  });

  it("gives a point per day", () => {
    expect(out.series).toEqual([
      { date: "2026-12-12", pageviews: 3, visitors: 1, sessions: 2 },
      { date: "2026-12-13", pageviews: 1, visitors: 1, sessions: 1 },
    ]);
  });

  it("breaks sessions down by their entry page view", () => {
    expect(out.breakdowns.pages[0]).toEqual({ key: "/", pageviews: 2, sessions: 2 });
    expect(out.breakdowns.referrers).toEqual([
      { key: "www.google.com", sessions: 1 },
      { key: "www.linkedin.com", sessions: 1 },
    ]);
    expect(out.breakdowns.channels.map((c) => c.key).sort()).toEqual([
      "direct",
      "search",
      "social",
    ]);
    expect(out.breakdowns.devices[0]).toEqual({ key: "desktop", sessions: 2 });
    expect(out.breakdowns.countries).toContainEqual({ key: "(unknown)", sessions: 2 });
    expect(out.events).toEqual([{ key: "form_submit:booking", count: 1 }]);
  });

  it("counts link taps by item id, and a tap is not a bounce", () => {
    const r = summarise(
      [
        pv("2026-12-12", "s1", "/links", { entry: true }),
        ev("2026-12-12", "s1", "link_tap", "instagram"),
      ],
      R("2026-12-12", "2026-12-12"),
    );
    expect(r.events).toEqual([{ key: "link_tap:instagram", count: 1 }]);
    expect(r.totals.bounceRate).toBe(0);
  });

  it("keeps every link tap, without crowding out the other events", () => {
    const session = [pv("2026-12-12", "s1", "/links", { entry: true })];
    // 25 other keys, each counted twice, so they all outrank a single tap.
    const clicks = Array.from({ length: 25 }, (_, i) =>
      ev("2026-12-12", "s1", "cta_click", `cta-${i}`),
    );
    const taps = ["instagram", "github", "x"].map((id) => ev("2026-12-12", "s1", "link_tap", id));
    const r = summarise(
      [...session, ...clicks, ...clicks, ...taps, taps[1]],
      R("2026-12-12", "2026-12-12"),
    );
    expect(r.events.filter((e) => e.key.startsWith("link_tap:"))).toEqual([
      { key: "link_tap:github", count: 2 },
      { key: "link_tap:instagram", count: 1 },
      { key: "link_tap:x", count: 1 },
    ]);
    expect(r.events.filter((e) => e.key.startsWith("cta_click:"))).toHaveLength(20);
    expect(r.events).toHaveLength(23);
  });

  it("caps link taps at 200, since anyone can post a made-up id", () => {
    const taps = Array.from({ length: 201 }, (_, i) =>
      ev("2026-12-12", "s1", "link_tap", `id-${i}`),
    );
    const r = summarise(
      [pv("2026-12-12", "s1", "/links", { entry: true }), ...taps],
      R("2026-12-12", "2026-12-12"),
    );
    expect(r.events).toHaveLength(200);
  });

  it("leaves out bot-like sessions and caps time per page at 30 minutes", () => {
    const flood = Array.from({ length: BOT_PAGEVIEWS + 1 }, (_, i) =>
      pv("2026-12-12", "bot", `/blog/p${i % 3}`, { sec: i % 60 }),
    );
    const long = [
      pv("2026-12-12", "s9", "/", { entry: true }),
      leave("2026-12-12", "s9", 5 * CAP_MS),
    ];
    const r = summarise([...flood, ...long], R("2026-12-12", "2026-12-12"));
    expect(r.totals.sessions).toBe(1);
    expect(r.excludedSessions).toBe(1);
    expect(r.totals.avgDurationMs).toBe(CAP_MS);
  });

  it("buckets by week (from Monday) past 31 days, and says nothing about empty ranges", () => {
    expect(weekOf("2026-12-13")).toBe("2026-12-07");
    const r = summarise([], R("2026-10-01", "2026-12-13"));
    expect(r.bucket).toBe("week");
    expect(r.totals).toEqual({
      pageviews: 0,
      visitors: 0,
      sessions: 0,
      bounceRate: null,
      avgDurationMs: null,
      pagesPerSession: null,
    });
  });
});

describe("buildTraffic", () => {
  const events = [
    pv("2026-12-05", "a", "/", { entry: true }),
    pv("2026-12-12", "b", "/", { entry: true }),
  ];
  const range = R("2026-12-07", "2026-12-13");

  it("compares with the week before when there's data for all of it", () => {
    const r = buildTraffic(events, range, {
      today: "2026-12-13",
      retentionDays: 90,
      firstDataDay: "2026-11-01",
    });
    expect(r.totals.sessions).toBe(1);
    expect(r.compareTotals.sessions).toBe(1);
    expect(r.partialToday).toBe(true);
  });

  it("doesn't compare when collecting started inside the previous period", () => {
    const r = buildTraffic(events, range, {
      today: "2026-12-13",
      retentionDays: 90,
      firstDataDay: "2026-12-05",
    });
    expect(r.compareTotals).toBeNull();
    expect(r.compareSeries).toBeNull();
  });
});
