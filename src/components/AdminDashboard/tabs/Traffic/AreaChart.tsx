import { useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { TrafficPoint } from "@/types/traffic";
import { formatCount, shortDay } from "./trafficView";
import "./areaChart.css";

const W = 600;
const H = 180;
const PAD_TOP = 12;

/**
 * Visitors over time as an area chart. Hover, or focus it and use the arrow
 * keys, to read each day. To assistive tech it's a slider over the days, so
 * screen readers switch to focus mode and speak each point as its value text;
 * the same values are also in a list for reading top to bottom.
 */
export function AreaChart({
  series,
  bucket,
  partialToday,
  label,
  compact = false,
}: {
  series: TrafficPoint[];
  bucket: "day" | "week";
  partialToday: boolean;
  /** What the chart shows, e.g. "Visitors per day, last 30 days". */
  label: string;
  compact?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const gradId = useId();
  const hintId = useId();
  const n = series.length;
  const max = Math.max(1, ...series.map((p) => p.visitors));

  const pts = useMemo(
    () =>
      series.map((p, i) => ({
        x: n === 1 ? W / 2 : (i / (n - 1)) * W,
        y: PAD_TOP + (1 - p.visitors / max) * (H - PAD_TOP),
      })),
    [series, n, max],
  );
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("");
  const area = n ? `${line}L${pts[n - 1].x.toFixed(1)},${H}L${pts[0].x.toFixed(1)},${H}Z` : "";

  const name = (i: number) =>
    `${bucket === "week" ? `Week of ${shortDay(series[i].date)}` : shortDay(series[i].date)}${
      i === n - 1 && partialToday ? " (so far)" : ""
    }`;
  const words = (i: number) =>
    `${name(i)}: ${formatCount(series[i].visitors)} ${series[i].visitors === 1 ? "visitor" : "visitors"}, ${formatCount(series[i].pageviews)} page views`;

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setActive(Math.round(f * (n - 1)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (n === 0) return;
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : n - 1);
    } else if (step) {
      e.preventDefault();
      // The first press reads the latest point rather than skipping past it.
      setActive((a) => (a === null ? n - 1 : Math.min(n - 1, Math.max(0, a + step))));
    } else if (e.key === "Escape") setActive(null);
  };

  const a = active !== null && active < n ? active : null;
  const left = a === null ? 0 : (pts[a].x / W) * 100;
  // Value text for the slider. The ends say so, so a press that can't move
  // further still tells the listener why nothing changed.
  const cur = a ?? n - 1;
  const valueText =
    n === 0
      ? "No data"
      : `${words(cur)}${n > 1 && cur === 0 ? ", first " + bucket : ""}${n > 1 && cur === n - 1 ? ", latest " + bucket : ""}`;

  return (
    <div className="ac" data-compact={compact || undefined} data-enter={compact ? undefined : ""}>
      <div
        ref={box}
        className="ac-plot"
        role="slider"
        aria-label={label}
        aria-describedby={hintId}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, n - 1)}
        aria-valuenow={Math.max(0, cur)}
        aria-valuetext={valueText}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        <span className="ac-max" aria-hidden="true">
          {formatCount(max)}
        </span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="ac-grad-top" />
              <stop offset="100%" className="ac-grad-bottom" />
            </linearGradient>
          </defs>
          <line className="ac-grid" x1="0" x2={W} y1={PAD_TOP} y2={PAD_TOP} />
          <line className="ac-grid" x1="0" x2={W} y1={(H + PAD_TOP) / 2} y2={(H + PAD_TOP) / 2} />
          <path d={area} fill={`url(#${gradId})`} />
          <path d={line} className="ac-line" vectorEffect="non-scaling-stroke" />
          {a !== null && (
            <line
              className="ac-cross"
              x1={pts[a].x}
              x2={pts[a].x}
              y1={0}
              y2={H}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {a !== null && (
          <>
            <span
              className="ac-dot"
              style={{ left: `${left}%`, top: `${(pts[a].y / H) * 100}%` }}
              aria-hidden="true"
            />
            <span
              className="ac-tip"
              data-side={left > 60 ? "left" : "right"}
              style={{ left: `${left}%` }}
              aria-hidden="true"
            >
              <strong>{formatCount(series[a].visitors)}</strong>{" "}
              {series[a].visitors === 1 ? "visitor" : "visitors"}
              <span>
                {name(a)} · {formatCount(series[a].pageviews)} views
              </span>
            </span>
          </>
        )}
      </div>
      <div className="ac-x" aria-hidden="true">
        <span>{n ? shortDay(series[0].date) : ""}</span>
        <span>{n > 1 ? (partialToday ? "Today" : shortDay(series[n - 1].date)) : ""}</span>
      </div>
      <p id={hintId} className="sr-only">
        Use the arrow keys to read each {bucket}.
      </p>
      <ul className="sr-only" aria-label={`${label}, every ${bucket}`}>
        {series.map((p, i) => (
          <li key={p.date}>{words(i)}</li>
        ))}
      </ul>
    </div>
  );
}
