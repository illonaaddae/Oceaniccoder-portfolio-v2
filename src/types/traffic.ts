/** GET /api/admin-insights/traffic (api/shared/analytics/traffic.js). */

export interface TrafficTotals {
  pageviews: number;
  /** Daily unique visitors, summed over the range. */
  visitors: number;
  sessions: number;
  bounceRate: number | null;
  avgDurationMs: number | null;
  pagesPerSession: number | null;
}

export interface TrafficPoint {
  /** A day, or the Monday of a week when bucket is "week". */
  date: string;
  pageviews: number;
  visitors: number;
  sessions: number;
}

export interface TrafficRow {
  key: string;
  sessions?: number;
  pageviews?: number;
  count?: number;
}

export interface Traffic {
  range: { from: string; to: string; bucket: "day" | "week" };
  /** The first day any page view was kept; null when there are none yet. */
  firstDataDay: string | null;
  partialToday: boolean;
  totals: TrafficTotals;
  /** The same length just before; null when it isn't all on record. */
  compareTotals: TrafficTotals | null;
  series: TrafficPoint[];
  compareSeries: TrafficPoint[] | null;
  breakdowns: {
    pages: TrafficRow[];
    entry: TrafficRow[];
    referrers: TrafficRow[];
    channels: TrafficRow[];
    devices: TrafficRow[];
    browsers: TrafficRow[];
    os: TrafficRow[];
    countries: TrafficRow[];
  };
  events: TrafficRow[];
  truncated: boolean;
}
