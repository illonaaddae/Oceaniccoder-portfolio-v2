import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuChartLine,
  LuClock,
  LuEye,
  LuFileText,
  LuGlobe,
  LuLogIn,
  LuMinus,
  LuMonitorSmartphone,
  LuMousePointerClick,
  LuRefreshCw,
  LuShare2,
  LuTrendingDown,
  LuTrendingUp,
  LuTriangleAlert,
  LuUndo2,
  LuUsers,
} from "react-icons/lu";
import type { Traffic } from "@/types/traffic";
import { useTraffic } from "./useTraffic";
import { AreaChart } from "./AreaChart";
import { Bars, type BarsProps } from "./Bars";
import {
  browserLabel,
  change,
  channelLabel,
  countryLabel,
  deviceLabel,
  eventLabel,
  formatCount,
  formatDuration,
  formatPercent,
  pageLabel,
  shortDay,
  type Change,
} from "./trafficView";
import "../Overview/overview.css";
import "./traffic.css";

const RANGES = [7, 30, 90] as const;
type Days = (typeof RANGES)[number];
const STORE = "oc_traffic_days";

function storedDays(): Days {
  try {
    const n = Number(window.localStorage.getItem(STORE));
    return (RANGES as readonly number[]).includes(n) ? (n as Days) : 30;
  } catch {
    return 30;
  }
}

/**
 * Who came to the site, and from where: first-party page views from
 * /api/visit, counted by /api/admin-insights/traffic. No cookies; visitors
 * are counted once a day each.
 */
export default function TrafficTab({ now }: { now?: Date }) {
  const [days, setDays] = useState<Days>(storedDays);
  const t = useTraffic(days, true, now);
  const title = useRef<globalThis.HTMLHeadingElement>(null);
  const data = t.data && t.data.series.length > 0 ? t.data : null;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE, String(days));
    } catch {
      // Private mode: the choice just isn't remembered.
    }
  }, [days]);

  const lede = data?.firstDataDay
    ? `Who came to oceaniccoder.dev, and from where. Counting since ${shortDay(data.firstDataDay)}.`
    : "Who came to oceaniccoder.dev, and from where.";
  // One short line for screen readers when a range loads; the lede stays quiet.
  const status = t.loading ? "" : t.data ? `Showing the last ${days} days.` : "";
  // Retry unmounts its own button, so focus goes to the heading first.
  const retry = () => {
    title.current?.focus();
    t.reload();
  };

  return (
    <div className="ov tr">
      <header className="ov-head tr-head">
        <div className="tr-title">
          <h1 ref={title} tabIndex={-1}>
            Traffic
          </h1>
          <p className="ov-lede">{lede}</p>
          <p className="sr-only" role="status">
            {status}
          </p>
        </div>
        <div className="tr-controls">
          <div className="dash-pills" role="group" aria-label="Range">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                className="dash-pill"
                aria-pressed={d === days}
                onClick={() => setDays(d)}
              >
                {d} days
              </button>
            ))}
          </div>
          <button
            type="button"
            className="rd-btn rd-btn-secondary tr-refresh"
            onClick={() => {
              if (!t.loading) t.reload();
            }}
            aria-disabled={t.loading || undefined}
          >
            <LuRefreshCw aria-hidden="true" /> Refresh
          </button>
        </div>
      </header>

      {t.error && (
        <div className="ov-error" role="alert">
          <LuTriangleAlert className="ov-error-icon" aria-hidden="true" />
          <p>Traffic couldn&apos;t load. {t.error}</p>
          <button type="button" className="rd-btn rd-btn-secondary ov-retry" onClick={retry}>
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {!data && t.loading && <Loading />}
      {data && <Report data={data} days={days} />}
    </div>
  );
}

function Report({ data, days }: { data: Traffic; days: number }) {
  const { totals: cur, compareTotals: prev, breakdowns: b } = data;
  const empty = cur.sessions === 0;
  return (
    <>
      <section className="ov-flow" aria-labelledby="tr-kpi-h">
        <h2 id="tr-kpi-h" className="sr-only">
          Totals for the last {days} days
        </h2>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ol role="list">
          <Kpi
            icon={LuUsers}
            label="Visitors"
            value={formatCount(cur.visitors)}
            change={change(cur.visitors, prev?.visitors, days)}
          />
          <Kpi
            icon={LuEye}
            label="Page views"
            value={formatCount(cur.pageviews)}
            change={change(cur.pageviews, prev?.pageviews, days)}
          />
          <Kpi
            icon={LuClock}
            label="Time on site"
            value={formatDuration(cur.avgDurationMs)}
            sub="average a visit"
            change={change(cur.avgDurationMs, prev?.avgDurationMs, days)}
          />
          <Kpi
            icon={LuUndo2}
            label="Left after one page"
            value={formatPercent(cur.bounceRate)}
            sub="of visits"
            change={change(cur.bounceRate, prev?.bounceRate, days, {
              lowerIsBetter: true,
              points: true,
            })}
          />
        </ol>
        {!prev && !empty && (
          <p className="ov-note">No earlier {days} days on record yet to compare with.</p>
        )}
      </section>

      {empty ? (
        <section className="ov-panel" aria-labelledby="tr-empty-h">
          <div className="ov-empty">
            <span className="ov-empty-icon" aria-hidden="true">
              <LuChartLine />
            </span>
            <h2 id="tr-empty-h" className="ov-empty-title tr-empty-title">
              No visits in the last {days} days yet
            </h2>
            <p className="ov-meta">
              Page views show here within a minute of a visit. Visitors with Do Not Track or Global
              Privacy Control on aren&apos;t counted.
            </p>
          </div>
        </section>
      ) : (
        <>
          <section className="ov-panel" aria-labelledby="tr-trend-h">
            <PanelHead id="tr-trend-h" icon={LuChartLine} title="Visitors over time" />
            <AreaChart
              series={data.series}
              bucket={data.range.bucket}
              partialToday={data.partialToday}
              label={`Visitors per ${data.range.bucket}, last ${days} days`}
            />
          </section>

          <div className="ov-grid ov-grid-even">
            <Breakdown
              id="tr-pages"
              icon={LuFileText}
              title="Pages they read"
              rows={b.pages}
              value="pageviews"
              unit="views"
              label={pageLabel}
            />
            <section className="ov-panel" aria-labelledby="tr-src-h">
              <PanelHead id="tr-src-h" icon={LuShare2} title="Where they came from" />
              <Bars enter rows={b.channels} value="sessions" unit="visits" label={channelLabel} />
              {b.referrers.length > 0 && (
                <>
                  <h3 className="tr-sub">Sites that sent them</h3>
                  <Bars enter rows={b.referrers} value="sessions" unit="visits" label={(k) => k} />
                </>
              )}
            </section>
          </div>

          <div className="ov-grid ov-grid-even">
            <section className="ov-panel" aria-labelledby="tr-dev-h">
              <PanelHead id="tr-dev-h" icon={LuMonitorSmartphone} title="Devices" />
              <Bars enter rows={b.devices} value="sessions" unit="visits" label={deviceLabel} />
              <h3 className="tr-sub">Browsers</h3>
              <Bars enter rows={b.browsers} value="sessions" unit="visits" label={browserLabel} />
            </section>
            <section className="ov-panel" aria-labelledby="tr-cc-h">
              <PanelHead id="tr-cc-h" icon={LuGlobe} title="Countries" />
              <Bars enter rows={b.countries} value="sessions" unit="visits" label={countryLabel} />
              <p className="ov-note">Guessed from each visitor&apos;s time zone, not their IP.</p>
            </section>
          </div>

          <div className="ov-grid ov-grid-even">
            <Breakdown
              id="tr-entry"
              icon={LuLogIn}
              title="First page they saw"
              rows={b.entry}
              value="sessions"
              unit="visits"
              label={pageLabel}
            />
            <Breakdown
              id="tr-ev"
              icon={LuMousePointerClick}
              title="What they did"
              rows={data.events}
              value="count"
              unit="times"
              label={eventLabel}
              none="No messages, bookings, briefs or clicks in this range."
            />
          </div>
        </>
      )}

      <p className="ov-note tr-foot">
        Visitors are counted once a day each, without cookies, so a person who comes back on three
        days counts three times.
        {data.truncated &&
          " This range had too many page views to read in full; the numbers are a floor."}
      </p>
    </>
  );
}

function PanelHead({ id, icon: Icon, title }: { id: string; icon: IconType; title: string }) {
  return (
    <div className="ov-ph">
      <span className="ov-chip" aria-hidden="true">
        <Icon />
      </span>
      <h2 id={id} className="ov-ph-title">
        {title}
      </h2>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  change: c,
}: {
  icon: IconType;
  label: string;
  value: string;
  sub?: string;
  change: Change | null;
}) {
  const Arrow = !c
    ? null
    : c.dir === "up"
      ? LuTrendingUp
      : c.dir === "down"
        ? LuTrendingDown
        : LuMinus;
  const tone = !c || c.good === null ? undefined : c.good ? "ok" : "danger";
  return (
    <li className="ov-step">
      <div className="ov-step-box">
        <span className="ov-step-top">
          <span className="ov-chip ov-step-chip" aria-hidden="true">
            <Icon />
          </span>
          <span className="ov-step-label">{label}</span>
        </span>
        <span className="ov-step-value">{value}</span>
        {sub && <span className="ov-step-sub">{sub}</span>}
        {c && (
          <span className="tr-change" data-tone={tone}>
            {Arrow && <Arrow aria-hidden="true" />}
            {c.text}
          </span>
        )}
      </div>
    </li>
  );
}

function Breakdown({
  id,
  icon,
  title,
  none = "Nothing in this range.",
  ...bars
}: {
  id: string;
  icon: IconType;
  title: string;
  none?: string;
} & BarsProps) {
  return (
    <section className="ov-panel" aria-labelledby={`${id}-h`}>
      <PanelHead id={`${id}-h`} icon={icon} title={title} />
      {bars.rows.length === 0 ? (
        <p className="ov-meta tr-none">{none}</p>
      ) : (
        <Bars enter {...bars} />
      )}
    </section>
  );
}

function Loading(): ReactNode {
  return (
    <div className="tr-loading" aria-hidden="true">
      <div className="tr-loading-kpis">
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className="ov-skel tr-skel-kpi" />
        ))}
      </div>
      <span className="ov-skel tr-skel-chart" />
    </div>
  );
}
