import type { CSSProperties } from "react";
import type { TrafficRow } from "@/types/traffic";
import { formatCount } from "./trafficView";
import "./traffic.css";

export interface BarsProps {
  rows: TrafficRow[];
  value: "sessions" | "pageviews" | "count";
  /** Said after each number, for screen readers: "12 visits" (plural; "1 visit" is made from it). */
  unit: string;
  label: (key: string) => string;
  limit?: number;
  /** Grow in once on first show (the Traffic page; not the Overview). */
  enter?: boolean;
}

/** A ranked list with an inline bar, longest first. `limit` rows shown (8). */
export function Bars({ rows, value, unit, label, limit = 8, enter = false }: BarsProps) {
  // Largest first, whatever order the rows came in.
  const shown = [...rows].sort((a, b) => (b[value] ?? 0) - (a[value] ?? 0)).slice(0, limit);
  const max = Math.max(1, ...shown.map((r) => r[value] ?? 0));
  return (
    // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
    <ol className="tr-bars" role="list" data-enter={enter || undefined}>
      {shown.map((r, i) => {
        const n = r[value] ?? 0;
        const name = label(r.key);
        return (
          <li key={r.key} className="tr-bar-row">
            <span className="tr-bar-name">{name}</span>
            <span className="tr-bar-n">
              {formatCount(n)}
              <span className="sr-only"> {n === 1 ? unit.replace(/s$/, "") : unit}</span>
            </span>
            <span className="tr-track" aria-hidden="true">
              <span className="tr-fill" style={{ "--w": n / max, "--i": i } as CSSProperties} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
