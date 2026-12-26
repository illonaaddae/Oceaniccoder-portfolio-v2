// Turns raw page views (the `analytics` container, written by /api/visit) into
// the traffic numbers the admin dashboard shows. Pure: no I/O, so every
// definition is unit-tested. Definitions follow
// docs/plans/2026-10-12-admin-analytics-design.md §5.3:
//
// - Session: a distinct `sid` within a UTC day (Ghana is UTC+0).
// - Visitor: a distinct daily visitor hash `vh`. Across days, visitors are
//   daily uniques summed (the hash's salt changes daily on purpose).
// - Bounce: a session with one page view and no cta_click, outbound,
//   form_submit, resume_download or link_tap event.
// - Time on site: each page view's `prevMs` plus the session's last `leave.ms`,
//   each capped at 30 minutes.
// - A session with more than 200 page views in a day is treated as a bot and
//   left out of everything.
//
// Source breakdowns (entry page, referrer, channel, device, browser, OS,
// country) count sessions by their entry page view; Pages counts page views.

const DAY_MS = 24 * 60 * 60 * 1000;
const CAP_MS = 30 * 60 * 1000;
const BOT_PAGEVIEWS = 200;
const INTERACTIONS = new Set([
  "cta_click",
  "outbound",
  "form_submit",
  "resume_download",
  "link_tap",
]);
const TOP = 20;
// Link taps are counted per item, so they are listed apart from the other
// events. Capped because anyone can post a made-up id.
const LINK_TAP_TOP = 200;
const LINK_TAP_PREFIX = "link_tap:";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (day) => Date.parse(`${day}T00:00:00Z`);
const capped = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.min(ms, CAP_MS) : 0);

/** Every day from `from` to `to`, inclusive. */
function daysBetween(from, to) {
  const out = [];
  for (let t = dayMs(from); t <= dayMs(to); t += DAY_MS) out.push(isoDay(t));
  return out;
}

/**
 * Reads ?from=&to= (UTC days, inclusive). Defaults to the last 30 days.
 * `to` may not be after today; the range may not start before the oldest raw
 * day kept (retention). Returns { from, to, days } or { error }.
 */
function parseRange(query, today, retentionDays) {
  const to = query.to || today;
  const realDay = (d) =>
    typeof d === "string" && DAY_RE.test(d) && !Number.isNaN(dayMs(d)) && isoDay(dayMs(d)) === d;
  if (!realDay(to)) return { error: "Use from and to as YYYY-MM-DD." };
  const from = query.from || isoDay(dayMs(to) - 29 * DAY_MS);
  if (!realDay(from)) return { error: "Use from and to as YYYY-MM-DD." };
  if (to > today) return { error: "The range can't end after today." };
  if (from > to) return { error: "The range starts after it ends." };
  const oldest = isoDay(dayMs(today) - (retentionDays - 1) * DAY_MS);
  if (from < oldest) return { error: `Traffic covers the last ${retentionDays} days only.` };
  return { from, to, days: daysBetween(from, to).length };
}

/** The period of the same length just before { from, to }. */
function previousRange({ from, days }) {
  const to = isoDay(dayMs(from) - DAY_MS);
  return { from: isoDay(dayMs(to) - (days - 1) * DAY_MS), to, days };
}

/** Monday of the week a day falls in (weeks start on Monday). */
function weekOf(day) {
  const t = dayMs(day);
  const back = (new Date(t).getUTCDay() + 6) % 7;
  return isoDay(t - back * DAY_MS);
}

function top(map, valueKey = "sessions", limit = TOP) {
  return [...map.entries()]
    .map(([key, v]) => (typeof v === "number" ? { key, [valueKey]: v } : { key, ...v }))
    .sort((a, b) => b[valueKey] - a[valueKey] || String(a.key).localeCompare(String(b.key)))
    .slice(0, limit);
}

/** The top events, then every link tap, so neither pushes the other out. */
function topEvents(counts) {
  const taps = new Map();
  const others = new Map();
  for (const [key, count] of counts) {
    (key.startsWith(LINK_TAP_PREFIX) ? taps : others).set(key, count);
  }
  return [...top(others, "count"), ...top(taps, "count", LINK_TAP_TOP)];
}

const bump = (map, key, by = 1) => map.set(key, (map.get(key) || 0) + by);

/**
 * Counts one range. `events` may hold days outside it; they're ignored.
 * Returns totals, a series (by day, or by week for ranges over 31 days) and
 * breakdowns.
 */
function summarise(events, range) {
  const inRange = events.filter((e) => e && e.day >= range.from && e.day <= range.to);

  // Group by day and session.
  const sessions = new Map(); // `${day}|${sid}` → session
  for (const e of inRange) {
    if (!e.sid) continue;
    const key = `${e.day}|${e.sid}`;
    let s = sessions.get(key);
    if (!s) {
      s = { day: e.day, views: [], leaves: [], interacted: false, events: [], vh: null };
      sessions.set(key, s);
    }
    if (e.type === "pv") {
      s.views.push(e);
      if (e.vh) s.vh = e.vh;
    } else if (e.type === "leave") s.leaves.push(e);
    else if (e.type === "ev") {
      s.events.push(e);
      if (INTERACTIONS.has(e.name)) s.interacted = true;
      if (e.vh) s.vh = s.vh || e.vh;
    }
  }

  const bucketOf = range.days > 31 ? weekOf : (d) => d;
  const series = new Map(
    [...new Set(daysBetween(range.from, range.to).map(bucketOf))].map((b) => [
      b,
      { date: b, pageviews: 0, visitors: 0, sessions: 0 },
    ]),
  );
  const dailyVisitors = new Map(); // day → Set(vh)
  const pages = new Map();
  const entry = new Map();
  const referrers = new Map();
  const channels = new Map();
  const devices = new Map();
  const browsers = new Map();
  const os = new Map();
  const countries = new Map();
  const eventCounts = new Map();

  let pageviews = 0;
  let sessionCount = 0;
  let bounces = 0;
  let engagedMs = 0;
  let withDuration = 0;
  let excluded = 0;

  for (const s of sessions.values()) {
    if (s.views.length === 0) continue;
    if (s.views.length > BOT_PAGEVIEWS) {
      excluded += 1;
      continue;
    }
    s.views.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    const first = s.views.find((v) => v.entry) || s.views[0];

    sessionCount += 1;
    pageviews += s.views.length;
    if (s.views.length === 1 && !s.interacted) bounces += 1;

    const lastLeave = s.leaves.sort((a, b) => String(a.ts).localeCompare(String(b.ts))).at(-1);
    const ms =
      s.views.reduce((n, v) => n + capped(v.prevMs), 0) + capped(lastLeave && lastLeave.ms);
    if (ms > 0) {
      engagedMs += ms;
      withDuration += 1;
    }

    const point = series.get(bucketOf(s.day));
    if (point) {
      point.pageviews += s.views.length;
      point.sessions += 1;
    }
    if (s.vh) {
      if (!dailyVisitors.has(s.day)) dailyVisitors.set(s.day, new Set());
      dailyVisitors.get(s.day).add(s.vh);
    }

    const seen = new Set();
    for (const v of s.views) {
      const p = pages.get(v.path) || { pageviews: 0, sessions: 0 };
      p.pageviews += 1;
      if (!seen.has(v.path)) {
        p.sessions += 1;
        seen.add(v.path);
      }
      pages.set(v.path, p);
    }
    bump(entry, first.path);
    if (first.ref) bump(referrers, first.ref);
    bump(channels, first.ch || "direct");
    bump(devices, first.dev || "(unknown)");
    bump(browsers, first.br || "(unknown)");
    bump(os, first.os || "(unknown)");
    bump(countries, first.cc || "(unknown)");
    for (const e of s.events) bump(eventCounts, e.prop ? `${e.name}:${e.prop}` : e.name);
  }

  // Visitors: daily uniques, summed into each bucket and the total.
  let visitors = 0;
  for (const [day, set] of dailyVisitors) {
    visitors += set.size;
    const point = series.get(bucketOf(day));
    if (point) point.visitors += set.size;
  }

  return {
    totals: {
      pageviews,
      visitors,
      sessions: sessionCount,
      bounceRate: sessionCount ? bounces / sessionCount : null,
      avgDurationMs: withDuration ? Math.round(engagedMs / withDuration) : null,
      pagesPerSession: sessionCount ? pageviews / sessionCount : null,
    },
    excludedSessions: excluded,
    series: [...series.values()],
    bucket: range.days > 31 ? "week" : "day",
    breakdowns: {
      pages: top(pages, "pageviews"),
      entry: top(entry),
      referrers: top(referrers),
      channels: top(channels),
      devices: top(devices),
      browsers: top(browsers),
      os: top(os),
      countries: top(countries),
    },
    events: topEvents(eventCounts),
  };
}

/**
 * The whole response: this range, the one before it when it's inside the raw
 * retention window, and the first day with any data (the UI hides deltas
 * from before it).
 */
function buildTraffic(events, range, { today, retentionDays, firstDataDay }) {
  const current = summarise(events, range);
  const prev = previousRange(range);
  const oldest = isoDay(dayMs(today) - (retentionDays - 1) * DAY_MS);
  const comparable = prev.from >= oldest && firstDataDay !== null && firstDataDay <= prev.from;
  const before = comparable ? summarise(events, prev) : null;
  return {
    range: { from: range.from, to: range.to, bucket: current.bucket },
    firstDataDay,
    partialToday: range.to === today,
    totals: current.totals,
    compareTotals: before ? before.totals : null,
    series: current.series,
    compareSeries: before ? before.series : null,
    breakdowns: current.breakdowns,
    events: current.events,
    excludedSessions: current.excludedSessions,
  };
}

module.exports = {
  parseRange,
  previousRange,
  summarise,
  buildTraffic,
  daysBetween,
  weekOf,
  BOT_PAGEVIEWS,
  CAP_MS,
};
