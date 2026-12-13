import { useRef } from "react";
import type { IconType } from "react-icons";
import {
  LuAward,
  LuChartLine,
  LuChevronRight,
  LuEye,
  LuFolderGit2,
  LuMinus,
  LuNewspaper,
  LuRefreshCw,
  LuTrendingDown,
  LuTrendingUp,
  LuTriangleAlert,
} from "react-icons/lu";
import type { BlogPost, Certification, Project } from "@/types";
import type { TabType } from "../../types";
import { TabLink } from "../../shell/TabLink";
import { AreaChart } from "../Traffic/AreaChart";
import { Bars } from "../Traffic/Bars";
import { useTraffic } from "../Traffic/useTraffic";
import {
  change,
  channelLabel,
  formatCount,
  formatDuration,
  formatPercent,
  pageLabel,
} from "../Traffic/trafficView";

const DAYS = 30;

/**
 * "Your site" on the admin Overview: last 30 days of real traffic as a chart,
 * the top pages and sources beside it, and what's live on the site in a
 * slim line underneath.
 */
export function SitePanel({
  projects,
  blogPosts,
  certifications,
  siteViews,
  loading,
  now,
}: {
  projects: Project[];
  blogPosts: BlogPost[];
  certifications: Certification[];
  /** The old all-time sessions counter; null when it couldn't be read. */
  siteViews: number | null;
  loading: boolean;
  now?: Date;
}) {
  const t = useTraffic(DAYS, true, now);
  const heading = useRef<globalThis.HTMLHeadingElement>(null);
  const d = t.data;
  const cur = d?.totals;
  const delta = cur ? change(cur.visitors, d?.compareTotals?.visitors, DAYS) : null;
  const Arrow = !delta
    ? null
    : delta.dir === "up"
      ? LuTrendingUp
      : delta.dir === "down"
        ? LuTrendingDown
        : LuMinus;
  const published = blogPosts.filter((b) => b.published).length;
  const counts: { icon: IconType; tab?: TabType; label: string; value: string }[] = [
    { icon: LuFolderGit2, tab: "projects", label: "Projects", value: String(projects.length) },
    { icon: LuNewspaper, tab: "blog", label: "Posts published", value: String(published) },
    {
      icon: LuAward,
      tab: "certifications",
      label: "Certifications",
      value: String(certifications.length),
    },
    {
      icon: LuEye,
      label: "Sessions, all time",
      value: typeof siteViews !== "number" ? "—" : formatCount(siteViews),
    },
  ];

  return (
    <section className="ov-panel ov-site" aria-labelledby="ov-site-h">
      <div className="ov-ph">
        <span className="ov-chip" aria-hidden="true">
          <LuChartLine />
        </span>
        <h2 id="ov-site-h" className="ov-ph-title" ref={heading} tabIndex={-1}>
          Your site
        </h2>
        <TabLink tab="traffic" className="ov-ph-link">
          Traffic
          <LuChevronRight aria-hidden="true" />
        </TabLink>
      </div>

      {t.error && !d ? (
        <div className="ov-site-error" role="alert">
          <LuTriangleAlert aria-hidden="true" />
          <p>Traffic couldn&apos;t load. {t.error}</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary ov-retry"
            onClick={() => {
              // The button goes away while it reloads; keep focus in the panel.
              heading.current?.focus();
              t.reload();
            }}
          >
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      ) : !d || !cur ? (
        <div className="ov-site-grid" aria-hidden="true">
          <span className="ov-skel ov-site-skel-main" />
          <span className="ov-skel ov-site-skel-side" />
        </div>
      ) : (
        <div className="ov-site-grid">
          <div className="ov-site-main">
            <p className="ov-site-big">
              <span className="ov-site-num">{formatCount(cur.visitors)}</span>
              <span className="ov-site-unit">
                {cur.visitors === 1 ? "visitor" : "visitors"} in the last {DAYS} days
              </span>
            </p>
            {delta && (
              <p
                className="tr-change ov-site-change"
                data-tone={delta.good === null ? undefined : delta.good ? "ok" : "danger"}
              >
                {Arrow && <Arrow aria-hidden="true" />}
                {delta.text}
              </p>
            )}
            <dl className="ov-site-mini">
              <div>
                <dt>Page views</dt>
                <dd>{formatCount(cur.pageviews)}</dd>
              </div>
              <div>
                <dt>Time on site</dt>
                <dd>{formatDuration(cur.avgDurationMs)}</dd>
              </div>
              <div>
                <dt>Left after one page</dt>
                <dd>{formatPercent(cur.bounceRate)}</dd>
              </div>
            </dl>
            {cur.sessions === 0 ? (
              <p className="ov-meta ov-site-none">
                No visits recorded in the last {DAYS} days yet. They show here within a minute of a
                visit.
              </p>
            ) : (
              <AreaChart
                compact
                series={d.series}
                bucket={d.range.bucket}
                partialToday={d.partialToday}
                label={`Visitors per day, last ${DAYS} days`}
              />
            )}
          </div>
          {cur.sessions > 0 && (
            <div className="ov-site-side">
              <h3 className="tr-sub ov-site-h3">Top pages</h3>
              <Bars
                rows={d.breakdowns.pages}
                value="pageviews"
                unit="views"
                label={pageLabel}
                limit={4}
              />
              <h3 className="tr-sub ov-site-h3">Where they came from</h3>
              <Bars
                rows={d.breakdowns.channels}
                value="sessions"
                unit="visits"
                label={channelLabel}
                limit={3}
              />
            </div>
          )}
        </div>
      )}

      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ul className="ov-site-counts" role="list" aria-label="On the site">
        {counts.map((c) => {
          const Icon = c.icon;
          const body = (
            <>
              <Icon aria-hidden="true" />
              <span className="ov-site-count-n" aria-hidden={c.value === "—" || undefined}>
                {loading ? "…" : c.value}
              </span>
              {c.value === "—" && <span className="sr-only">couldn&apos;t load</span>}
              <span className="ov-site-count-l">{c.label}</span>
            </>
          );
          return (
            <li key={c.label}>
              {c.tab ? (
                <TabLink tab={c.tab} className="ov-site-count">
                  {body}
                </TabLink>
              ) : (
                <span className="ov-site-count">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
