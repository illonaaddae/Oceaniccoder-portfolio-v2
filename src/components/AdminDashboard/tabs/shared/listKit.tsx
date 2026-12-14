/**
 * The parts every redesigned list tab shares (Payments onward): totals cards,
 * the load alert, search, column sorting with a phone "Sort by", the drawer's
 * facts and alerts. Styles: listPage.css on top of Client work, Quotes and the
 * Overview's cards.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import type { IconType } from "react-icons";
import {
  LuArrowDown,
  LuArrowUp,
  LuRefreshCw,
  LuSearch,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import { SortBar, type SortChoice, type SortDir } from "../../shell/SortBar";
import { cedisFirst, formatMoney, type CurrencyTotals } from "./money";
import "../Overview/overview.css";
import "../ClientWork/clientWork.css";
import "../Quotes/quotes.css";
import "./listPage.css";

/** The value, once it has stopped changing for `ms` (so typing isn't read out per key). */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** The first line or so of a long text, for a list row. */
export function snippet(text: string | undefined, max = 120): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** "Ama Mensah" → "AM"; "?" when there is no name. For avatars. */
export function initials(name: string | undefined): string {
  return (
    (name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "?"
  );
}

/** "12 Dec" in Accra, with the year only when it isn't this one. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Accra",
    ...(thisYear ? {} : { year: "numeric" }),
  });
}

/** "12 Dec 2026, 14:03" in Accra. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Accra",
  });
}

/** "14:03", for "Updated 14:03". */
export const clockTime = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** One money line per currency, "0.00" when there is nothing. */
export function MoneyLines({ totals }: { totals: CurrencyTotals }) {
  if (totals.length === 0) return <span className="lp-kpi-line">0.00</span>;
  return (
    <>
      {cedisFirst(totals).map((t) => (
        <span key={t.currency} className="lp-kpi-line" data-minor={t.minor || undefined}>
          {formatMoney(t.amount, t.currency)}
        </span>
      ))}
    </>
  );
}

/** One totals card. `money` shrinks the figure on phones so amounts stay on one line. */
export function Kpi({
  icon: Icon,
  label,
  tone,
  money,
  children,
  sub,
}: {
  icon: IconType;
  label: string;
  tone?: "danger" | "warn";
  money?: boolean;
  children: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <li className="ov-step">
      <div className="ov-step-box" role="group" aria-label={label}>
        <span className="ov-step-top">
          <span className="ov-chip" data-tone={tone} aria-hidden="true">
            <Icon />
          </span>
          <span className="ov-step-label">{label}</span>
        </span>
        <span className="ov-step-value lp-kpi-value" data-money={money ? "" : undefined}>
          {children}
        </span>
        {sub && <span className="ov-step-sub lp-kpi-sub">{sub}</span>}
      </div>
    </li>
  );
}

/** The totals row: an sr-only heading, cards, and skeletons while it loads. */
export function KpiRow({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <section className="ov-flow" aria-label="Totals">
      {loading ? (
        <div className="lp-kpi-skel" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="ov-skel" />
          ))}
        </div>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ol role="list">{children}</ol>
      )}
    </section>
  );
}

/**
 * An alert with a button to put it away; scrolled into view when it appears.
 * `focus` also moves focus to it, for an action's error in a drawer.
 */
export function Alert({
  children,
  onDismiss,
  focus,
}: {
  children: ReactNode;
  onDismiss: () => void;
  focus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
    if (focus) ref.current?.focus();
  }, [children, focus]);
  return (
    <div ref={ref} className="cw-alert" role="alert" tabIndex={focus ? -1 : undefined}>
      <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
      <p>{children}</p>
      <button type="button" className="cw-alert-x" aria-label="Dismiss" onClick={onDismiss}>
        <LuX aria-hidden="true" />
      </button>
    </div>
  );
}

/** The search box: an icon, a hidden label, a search field. */
export function SearchBox({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="lp-search">
      <span className="sr-only">{label}</span>
      <LuSearch aria-hidden="true" />
      <input
        type="search"
        className="dash-field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

/** Filter pills with counts, one pressed. */
export function Pills<K extends string>({
  label,
  pills,
  value,
  onChange,
}: {
  label: string;
  pills: { key: K; label: string; n: number }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="dash-pills" role="group" aria-label={label}>
      {pills.map((p) => (
        <button
          key={p.key}
          type="button"
          className="dash-pill"
          aria-pressed={value === p.key}
          onClick={() => onChange(p.key)}
        >
          {p.label}
          <span className="dash-pill-n">{p.n}</span>
        </button>
      ))}
    </div>
  );
}

/** A refresh button: spins while loading, stays focusable (aria-disabled). */
export function RefreshButton({ loading, onRefresh }: { loading: boolean; onRefresh: () => void }) {
  return (
    <button
      type="button"
      className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
      onClick={() => {
        if (!loading) onRefresh();
      }}
      aria-label="Refresh"
      aria-disabled={loading || undefined}
    >
      <LuRefreshCw aria-hidden="true" className={loading ? "cw-spin" : undefined} />
    </button>
  );
}

/** A column a list sorts by. `num` right-aligns it (amounts). */
export type SortCol<K extends string> = SortChoice<K> & { num?: boolean };

/**
 * Sorting for a list page: column header buttons (900px and up), the phone
 * "Sort by", and the sentence that announces it. Until she picks a sort the
 * rows keep the order they came in.
 */
export function useListSort<T, K extends string>({
  rows,
  cols,
  compare,
  initial,
  startsAsc,
  onChange,
  theme,
}: {
  rows: T[];
  cols: SortCol<K>[];
  compare: (a: T, b: T, key: K) => number;
  initial: { key: K; dir: SortDir };
  /** Keys that start A to Z / soonest first; the rest start biggest or newest. */
  startsAsc: K[];
  /** Called on every change, to go back to page 1. */
  onChange?: () => void;
  theme: "light" | "dark";
}) {
  const [sort, setSort] = useState(initial);
  const [sorted, setSorted] = useState(false);
  const list = useMemo(() => {
    if (!sorted) return rows;
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => sign * compare(a, b, sort.key));
  }, [rows, sorted, sort, compare]);

  const sortBy = (key: K) => {
    const flip = sorted && sort.key === key;
    setSorted(true);
    onChange?.();
    setSort((s) =>
      flip
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: startsAsc.includes(key) ? "asc" : "desc" },
    );
  };
  const pick = (key: K) => {
    if (sorted && sort.key === key) return;
    sortBy(key);
  };
  const flip = () => {
    setSorted(true);
    onChange?.();
    setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }));
  };

  const head = (key: K) => {
    const c = cols.find((x) => x.key === key)!;
    const on = sorted && sort.key === key;
    const Arrow = sort.dir === "asc" ? LuArrowUp : LuArrowDown;
    return (
      <button
        key={c.key}
        type="button"
        className={`ql-sort${c.num ? " ql-num" : ""}`}
        onClick={() => sortBy(c.key)}
      >
        {c.label}
        <span className="sr-only">
          {on ? `, sorted ${sort.dir === "asc" ? c.asc : c.desc}` : ", sort"}
        </span>
        {on && <Arrow aria-hidden="true" />}
      </button>
    );
  };

  const current = cols.find((c) => c.key === sort.key)!;
  const status = sorted
    ? `Sorted by ${current.label.toLowerCase()}, ${sort.dir === "asc" ? current.asc : current.desc}.`
    : "";
  const bar = (
    <SortBar
      choices={cols}
      sortKey={sort.key}
      dir={sort.dir}
      onPick={pick}
      onFlip={flip}
      theme={theme}
    />
  );
  return { list, head, bar, status };
}

/** A value, or a dash to see and words to hear. */
export function OrNone({ value, none = "not set" }: { value?: ReactNode; none?: string }) {
  if (value !== undefined && value !== null && value !== "") return <>{value}</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{none}</span>
    </>
  );
}

export interface Fact {
  icon: IconType;
  label: string;
  value: ReactNode;
}

/** Labelled facts in the drawer, two a row. */
export function Facts({ label, facts }: { label?: string; facts: Fact[] }) {
  return (
    <dl className="cw-facts" aria-label={label}>
      {facts.map((f) => {
        const Icon = f.icon;
        return (
          <div key={f.label} className="cw-fact">
            <dt>
              <Icon aria-hidden="true" /> {f.label}
            </dt>
            <dd>{f.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The drawer's top: a big figure and a status line. Takes focus after an action removes its button. */
export function DrawerSummary({
  figure,
  children,
  focusRef,
}: {
  figure: ReactNode;
  children?: ReactNode;

  focusRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="lp-sum" ref={focusRef} tabIndex={-1}>
      <p className="lp-sum-amount">{figure}</p>
      {children && <div className="lp-sum-line">{children}</div>}
    </div>
  );
}

/** Focus an element on the next frame, once React has rendered the button an action swapped in. */
export const focusNext = (el: { current: { focus: () => void } | null }) =>
  requestAnimationFrame(() => el.current?.focus());
