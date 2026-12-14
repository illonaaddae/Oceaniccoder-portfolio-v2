// GET /api/admin-insights/traffic?from=YYYY-MM-DD&to=YYYY-MM-DD: the site's
// traffic for the admin dashboard, counted from the raw page views /api/visit
// writes (api/shared/analytics/traffic.js has the definitions).
//
// Admin only (SWA admin role plus requireAdmin) and read only. Raw events
// live ANALYTICS_RAW_TTL_DAYS (default 90), so that's the furthest back a
// range can reach. Counting from raw events on each read is fine at this
// site's traffic; the design's nightly rollups
// (docs/plans/2026-10-12-admin-analytics-design.md §5.3) are the next step if
// a 30-day read ever passes ~50,000 events or gets slow.

const { requireAdmin } = require("../shared/adminAuth");
const { send } = require("../shared/http");
const { getDatabase } = require("../shared/cosmos");
const { buildTraffic, parseRange, previousRange } = require("../shared/analytics/traffic");

const DEFAULT_RETENTION_DAYS = 90;
// Ceilings per request, so a flood can't turn one dashboard load into a long,
// expensive scan: rows read and wall-clock time. Either one stops the read and
// reports `truncated`. Rows come newest day first, so the range asked for is
// complete before the comparison period loses anything.
const MAX_ROWS = 100000;
const READ_BUDGET_MS = 20000;
const FIELDS =
  "c.type, c.day, c.ts, c.sid, c.vh, c.path, c.entry, c.ref, c.ch, c.prevMs, c.ms, c.name, c.prop, c.dev, c.br, c.os, c.cc";

function retentionDays(env) {
  const days = Number(env.ANALYTICS_RAW_TTL_DAYS);
  return Number.isInteger(days) && days >= 1 && days <= 3650 ? days : DEFAULT_RETENTION_DAYS;
}

/** Reads raw events between two days, inclusive, within MAX_ROWS and READ_BUDGET_MS. */
async function readEvents(container, from, to, clock = Date.now) {
  const stopAt = clock() + READ_BUDGET_MS;
  const iterator = container.items.query(
    {
      query: `SELECT ${FIELDS} FROM c WHERE c.day >= @from AND c.day <= @to AND c.type IN ("pv", "leave", "ev") ORDER BY c.day DESC`,
      parameters: [
        { name: "@from", value: from },
        { name: "@to", value: to },
      ],
    },
    { maxItemCount: 1000 },
  );
  const rows = [];
  while (iterator.hasMoreResults()) {
    const { resources } = await iterator.fetchNext();
    rows.push(...(resources || []));
    if (rows.length >= MAX_ROWS) return { rows: rows.slice(0, MAX_ROWS), truncated: true };
    if (iterator.hasMoreResults() && clock() > stopAt) return { rows, truncated: true };
  }
  return { rows, truncated: false };
}

/** The first day any page view was kept, or null when there are none. */
async function readFirstDay(container, oldest) {
  const { resources } = await container.items
    .query({
      query: 'SELECT VALUE MIN(c.day) FROM c WHERE c.type = "pv" AND c.day >= @oldest',
      parameters: [{ name: "@oldest", value: oldest }],
    })
    .fetchAll();
  const day = resources && resources[0];
  return typeof day === "string" ? day : null;
}

/** The oldest raw day still kept, given today and the retention in days. */
function oldestKept(today, keep) {
  const t = Date.parse(`${today}T00:00:00Z`) - (keep - 1) * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

function createHandler(deps) {
  const env = deps.env || process.env;
  return async function (context, req) {
    const auth = await deps.requireAdmin(context, req);
    if (!auth || !auth.user) {
      return send(context, (auth && auth.status) || 401, {
        error: (auth && auth.error) || "Sign in again.",
      });
    }
    const action = (req.params && req.params.action) || "";
    if (action !== "traffic") return send(context, 404, { error: "Not found." });

    const today = deps.now().toISOString().slice(0, 10);
    const keep = retentionDays(env);
    const range = parseRange(req.query || {}, today, keep);
    if (range.error) return send(context, 400, { error: range.error });

    try {
      const container = deps.container();
      const prev = previousRange(range);
      const [firstDataDay, { rows, truncated }] = await Promise.all([
        readFirstDay(container, oldestKept(today, keep)),
        readEvents(container, prev.from, range.to),
      ]);
      if (truncated) context.log.warn(`admin-insights: read capped at ${MAX_ROWS} rows`);
      const body = buildTraffic(rows, range, { today, retentionDays: keep, firstDataDay });
      return send(context, 200, { ...body, truncated });
    } catch (err) {
      context.log.error(`admin-insights: ${err && (err.stack || err.message)}`);
      return send(context, 503, { error: "Traffic data is unavailable right now." });
    }
  };
}

module.exports = createHandler({
  requireAdmin,
  container: () => getDatabase().container("analytics"),
  now: () => new Date(),
});
module.exports.createHandler = createHandler;
module.exports.readEvents = readEvents;
