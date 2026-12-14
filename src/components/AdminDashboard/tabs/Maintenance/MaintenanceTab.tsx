import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LuCalendarClock,
  LuChevronRight,
  LuCircleCheck,
  LuHistory,
  LuTriangleAlert,
  LuWrench,
} from "react-icons/lu";
import { listPlans, type BillingState, type PlanRow } from "@/services/api/maintenanceAdmin";
import { formatMinor } from "@/utils/quoteMath";
import { DetailDrawer } from "../../shell/DetailDrawer";
import {
  Alert,
  Kpi,
  KpiRow,
  Pills,
  RefreshButton,
  SearchBox,
  clockTime,
  shortDate,
  useDebounced,
  useListSort,
  type SortCol,
} from "../shared/listKit";
import { PlanBody, PlanFooter, usePlanActions } from "./PlanDrawer";
import { payingBy, price, statusOf, TONE } from "./planLabels";
import "./maintenance.css";

const PAUSED: Record<Exclude<BillingState, "on">, string> = {
  off: "Billing is paused (MAINTENANCE_BILLING=off): no charges, invoices, reminders or stops run, and clients can't start or pay plans.",
  invalid:
    'MAINTENANCE_BILLING has a value other than "on" or "off", so billing is paused. Fix it in the app settings.',
};

const OPEN = ["scheduled", "active", "overdue"];
const isCurrent = (r: PlanRow) => r.current && OPEN.includes(r.plan.status);

type Filter = "all" | "current" | "overdue" | "ended";
const FILTERS: { key: Filter; label: string; test: (r: PlanRow) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "current", label: "Current", test: isCurrent },
  { key: "overdue", label: "Overdue", test: (r) => isCurrent(r) && r.plan.status === "overdue" },
  { key: "ended", label: "Ended", test: (r) => !isCurrent(r) },
];

type SortKey = "client" | "amount" | "status" | "next";
const COLS: SortCol<SortKey>[] = [
  { key: "client", label: "Client", asc: "A to Z", desc: "Z to A" },
  { key: "amount", label: "Amount", asc: "lowest first", desc: "highest first", num: true },
  { key: "status", label: "Status", asc: "A to Z", desc: "Z to A" },
  { key: "next", label: "Next", asc: "soonest first", desc: "latest first" },
];
const compare = (a: PlanRow, b: PlanRow, key: SortKey) => {
  if (key === "client") return a.clientName.localeCompare(b.clientName);
  if (key === "amount") return a.plan.amountMinor - b.plan.amountMinor;
  if (key === "status") return statusOf(a).label.localeCompare(statusOf(b).label);
  // Ended plans have no next date: they sort after every dated one.
  return (a.nextOn ?? "9999").localeCompare(b.nextOn ?? "9999");
};

/** "22 Dec" for a "2026-12-22" day (or a timestamp), with the year only when it isn't this one. */
const short = (iso: string | null | undefined) =>
  shortDate(iso ? `${iso.slice(0, 10)}T12:00:00Z` : null);

/** The row's date: the next payment, the start, or when it ended. */
const whenOf = (r: PlanRow) => {
  const p = r.plan;
  if (p.status === "cancelled") return `Ended ${short(p.cancelledAt)}`;
  if (p.status === "stopped") return `Stopped ${short(p.stoppedAt)}`;
  if (p.status === "scheduled" && !p.dunning) return `Starts ${short(p.startsOn)}`;
  return r.nextOn ? `Due ${short(r.nextOn)}` : "";
};

const matches = (r: PlanRow, q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [r.clientName, r.quoteNumber, r.title, r.plan.name, r.plan.clientEmail ?? ""].some((v) =>
    v.toLowerCase().includes(s),
  );
};

/**
 * Admin → Maintenance: every client's maintenance plan, overdue first. Each
 * opens in the side drawer with its payments, what happened, and the owner's
 * actions.
 */
export default function MaintenanceTab({ theme }: { theme: "light" | "dark" }) {
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [billing, setBilling] = useState<BillingState>("on");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  // The drawer follows the plan id, so a cancelled plan stays open as it moves to Ended.
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listPlans();
      setRows(data.rows);
      setBilling(data.billing);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const all = useMemo(() => rows ?? [], [rows]);
  const searched = useMemo(() => all.filter((r) => matches(r, search)), [all, search]);
  const filtered = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter)!.test;
    return searched.filter(test);
  }, [searched, filter]);
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare,
    initial: { key: "next", dir: "asc" },
    startsAsc: ["client", "status", "next"],
    theme,
  });
  const shown = sorting.list;

  const current = all.filter(isCurrent);
  const overdue = current.filter((r) => r.plan.status === "overdue");
  const ended = all.length - current.length;
  const soonest = current
    .filter((r) => r.nextOn && r.plan.status !== "overdue")
    .sort((a, b) => a.nextOn!.localeCompare(b.nextOn!))[0];

  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && !updatedAt;
  const open = openId ? all.find((r) => r.plan.id === openId) : undefined;

  const summaryRef = useRef<HTMLDivElement>(null);
  const actions = usePlanActions({ row: open, summaryRef, onChanged: load });

  return (
    <div className="cw lp mt">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Maintenance</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading plans…"
              : `${current.length} current ${current.length === 1 ? "plan" : "plans"}${
                  overdue.length ? `, ${overdue.length} overdue` : ""
                }`}
          </p>
          {updatedAt && (
            <p className="cw-meta lp-updated">
              {error
                ? `Couldn't refresh. Last updated ${clockTime(updatedAt)}`
                : `Updated ${clockTime(updatedAt)}`}
            </p>
          )}
        </div>
        <div className="cw-head-actions">
          <RefreshButton loading={loading} onRefresh={() => void load()} />
        </div>
      </header>

      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {billing !== "on" && (
        <div className="lp-banner" role="status">
          <LuTriangleAlert aria-hidden="true" />
          <p>{PAUSED[billing]}</p>
        </div>
      )}
      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}

      {(firstLoad || all.length > 0) && (
        <KpiRow loading={firstLoad}>
          <Kpi icon={LuCircleCheck} label="Current plans">
            {current.length}
          </Kpi>
          <Kpi
            icon={LuTriangleAlert}
            label="Overdue"
            tone={overdue.length ? "danger" : undefined}
            sub={overdue.length ? "A plan stops a week after it goes unpaid" : undefined}
          >
            {overdue.length}
          </Kpi>
          <Kpi
            icon={LuCalendarClock}
            label="Next payment"
            sub={
              soonest
                ? `${soonest.clientName} · ${formatMinor(soonest.plan.amountMinor, soonest.plan.currency)}`
                : undefined
            }
          >
            {soonest ? short(soonest.nextOn) : "None due"}
          </Kpi>
          <Kpi icon={LuHistory} label="Ended">
            {ended}
          </Kpi>
        </KpiRow>
      )}

      {all.length > 0 && (
        <>
          <Pills
            label="Show plans"
            pills={FILTERS.map((f) => ({
              key: f.key,
              label: f.label,
              n: searched.filter(f.test).length,
            }))}
            value={filter}
            onChange={setFilter}
          />
          <div className="lp-tools">
            <SearchBox
              label="Search plans"
              value={search}
              onChange={setSearch}
              placeholder="Client, quote number, project or plan"
            />
            {all.length > 1 && sorting.bar}
          </div>
        </>
      )}

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        rows && (
          <div className="cw-empty">
            <span className="cw-empty-icon" aria-hidden="true">
              <LuWrench />
            </span>
            <p className="cw-empty-title">
              {all.length === 0
                ? "No maintenance plans yet"
                : search.trim()
                  ? "No plans match your search"
                  : `No ${filter} plans`}
            </p>
            {all.length === 0 && (
              <p className="cw-meta">Clients choose one from the offer email after launch.</p>
            )}
          </div>
        )
      ) : (
        <div className="cw-list">
          <div className="cw-cols lp-cols mt-cols" role="group" aria-label="Sort plans">
            {sorting.head("client")}
            <span className="lp-col" aria-hidden="true">
              Plan
            </span>
            {sorting.head("amount")}
            {sorting.head("status")}
            {sorting.head("next")}
          </div>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list" aria-label="Plans">
            {shown.map((r) => {
              const status = statusOf(r);
              const when = whenOf(r);
              return (
                <li key={r.plan.id}>
                  <button
                    type="button"
                    className="cw-row lp-row mt-row"
                    aria-haspopup="dialog"
                    onClick={() => {
                      actions.reset();
                      setOpenId(r.plan.id);
                    }}
                  >
                    <span className="cw-who">
                      <span className="ql-icon" aria-hidden="true">
                        <LuWrench />
                      </span>
                      <span className="cw-who-text">
                        <span className="cw-name">{r.clientName}</span>
                        <span className="cw-meta">
                          <span className="sr-only">, </span>
                          {/* Phones have no Plan or date column: they lead this line. */}
                          <span className="lp-phone">
                            {when && `${when} · `}
                            {r.plan.name} ·{" "}
                          </span>
                          {r.quoteNumber} · {r.title}
                        </span>
                      </span>
                    </span>
                    <span className="cw-cell mt-plan">
                      <span className="sr-only">, plan </span>
                      {r.plan.name}
                      <span className="cw-meta">
                        <span className="sr-only">, </span>
                        {payingBy(r.plan)}
                      </span>
                    </span>
                    <span className="lp-amt">
                      <span className="sr-only">, </span>
                      {price(r.plan)}
                    </span>
                    <span className="cw-status" data-tone={TONE[status.tone]}>
                      <span className="sr-only">, status </span>
                      {status.label}
                    </span>
                    <span className="cw-cell cw-date lp-date">
                      <span className="sr-only">, </span>
                      {when}
                    </span>
                    <LuChevronRight className="cw-go" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <DetailDrawer
        open={!!open}
        onClose={() => setOpenId(null)}
        theme={theme}
        lead={
          <span className="qw-chip" aria-hidden="true">
            <LuWrench />
          </span>
        }
        title={open?.clientName}
        subtitle={open && `${open.quoteNumber} · ${open.title}`}
        footer={open && actions.canAct && <PlanFooter actions={actions} />}
      >
        {open && <PlanBody row={open} actions={actions} theme={theme} summaryRef={summaryRef} />}
      </DetailDrawer>
    </div>
  );
}
