import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LuArrowDown,
  LuArrowUp,
  LuChevronRight,
  LuFilePlus2,
  LuFileText,
  LuPlus,
  LuRefreshCw,
  LuTriangleAlert,
} from "react-icons/lu";
import { quoteAdmin } from "@/services/api/quotes";
import { formatMinor } from "@/utils/quoteMath";
import QuoteWorkspace, { STATUS_LABEL } from "./QuoteWorkspace";
import NewQuoteDrawer from "./NewQuoteDrawer";
import {
  clearPendingQuoteDraft,
  clearPendingQuoteOpen,
  peekPendingQuoteDraft,
  peekPendingQuoteOpen,
} from "./quoteHandoff";
import type { QuoteDraft, QuoteStatus, QuoteSummary } from "@/types/quote";
import "../ClientWork/clientWork.css";
import { useDash } from "../../shell/DashContext";
import { SortBar } from "../../shell/SortBar";
import "./quotes.css";

/** "paid": accepted and paid in full, shown as Completed. "accepted" then means still being paid. */
type Filter = "all" | QuoteStatus | "paid";
const STATUSES: QuoteStatus[] = ["draft", "sent", "accepted", "declined", "expired", "cancelled"];
const TONE: Record<QuoteStatus, string | undefined> = {
  draft: undefined,
  sent: "info",
  accepted: "ok",
  declined: "danger",
  expired: "warn",
  cancelled: undefined,
};

/** What happens next on a quote, in a few words. */
const PAID = "Completed";
const paidInFull = (q: QuoteSummary) => q.status === "accepted" && q.complete;
type SortKey = "title" | "client" | "total" | "paid" | "status" | "updated";
type Sort = { key: SortKey; dir: "asc" | "desc" };
/** What the header says, and how a sort by it reads aloud. */
const SORTS: { key: SortKey; label: string; num?: boolean; asc: string; desc: string }[] = [
  { key: "title", label: "Quote", asc: "A to Z", desc: "Z to A" },
  { key: "client", label: "Client", asc: "A to Z", desc: "Z to A" },
  { key: "total", label: "Total", num: true, asc: "lowest first", desc: "highest first" },
  { key: "paid", label: "Paid", asc: "least first", desc: "most first" },
];
const SORTS_END: typeof SORTS = [
  { key: "status", label: "Status", asc: "draft first", desc: "completed first" },
  { key: "updated", label: "Last change", asc: "oldest first", desc: "newest first" },
];
// Status order follows a quote's life; Completed sits after Accepted.
const statusRank = (q: QuoteSummary) => {
  const i = STATUSES.indexOf(q.status);
  return q.status === "accepted" && q.complete ? i + 0.5 : i;
};
function compare(a: QuoteSummary, b: QuoteSummary, key: SortKey): number {
  switch (key) {
    case "title":
      return a.title.localeCompare(b.title);
    case "client":
      return a.clientName.localeCompare(b.clientName);
    // Mixed currencies sort by the figure alone.
    case "total":
      return a.totalMinor - b.totalMinor;
    case "paid":
      return a.paidMinor - b.paidMinor;
    case "status":
      return statusRank(a) - statusRank(b);
    case "updated":
      return (a.updatedAt ?? "").localeCompare(b.updatedAt ?? "");
  }
}

function inFilter(q: QuoteSummary, f: Filter) {
  if (f === "all") return true;
  if (f === "paid") return paidInFull(q);
  if (f === "accepted") return q.status === "accepted" && !q.complete;
  return q.status === f;
}

function nextStep(q: QuoteSummary): { text: string; tone?: "warn" | "ok" } {
  switch (q.status) {
    case "draft":
      return { text: "Not sent yet" };
    case "sent":
      return { text: q.viewedAt ? `Opened ${shortDate(q.viewedAt)}` : "Not opened yet" };
    case "accepted":
      if (q.complete) return { text: "Fully paid", tone: "ok" };
      if (q.nextDue)
        return q.nextDue.overdue
          ? { text: `${q.nextDue.label} overdue`, tone: "warn" }
          : { text: `${q.nextDue.label} due` };
      return { text: "Nothing due now" };
    case "declined":
      return { text: "They said no" };
    case "expired":
      return { text: "Ran out before a reply" };
    default:
      return { text: "Cancelled" };
  }
}

const lastChange = (q: QuoteSummary) => q.updatedAt ?? q.sentAt ?? q.createdAt ?? null;

/** "USD 1,600" for whole amounts, so a column of money stays narrow. */
function money(minor: number, currency: string) {
  return minor % 100 === 0
    ? `${currency} ${(minor / 100).toLocaleString("en-GB")}`
    : formatMinor(minor, currency);
}

/** "12 Dec", with the year only when it isn't this one. */
function shortDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(thisYear ? {} : { year: "numeric" }),
  });
}

/**
 * Quotes: a list, with each quote opening in a wide side drawer (the quote's
 * steps beside its status, money and actions). New quote opens the same way.
 */
export default function QuotesTab({ theme }: { theme: string }) {
  const { toast } = useDash();
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  // A quote handed over from another tab opens straight away.
  const [openId, setOpenId] = useState<string | null>(() =>
    peekPendingQuoteDraft() ? null : peekPendingQuoteOpen(),
  );
  // undefined: no new quote; null: a blank one; a draft: one started elsewhere.
  const [creating, setCreating] = useState<Partial<QuoteDraft> | null | undefined>(
    () => peekPendingQuoteDraft() ?? undefined,
  );
  useEffect(() => {
    clearPendingQuoteDraft();
    clearPendingQuoteOpen();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { quotes: list } = await quoteAdmin<{ quotes: QuoteSummary[] }>("list");
      setQuotes(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load quotes.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const count = (f: Filter) => quotes.filter((q) => inFilter(q, f)).length;
  const [sort, setSort] = useState<Sort>({ key: "updated", dir: "desc" });
  // Only a sort she chose is announced, not the default on load.
  const [sorted, setSorted] = useState(false);
  const shown = useMemo(() => {
    const list = quotes.filter((q) => inFilter(q, filter));
    const sign = sort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => sign * compare(a, b, sort.key));
  }, [quotes, filter, sort]);
  const sortBy = (key: SortKey) => {
    setSorted(true);
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : // Names start A to Z; figures and dates start with the biggest or newest.
          { key, dir: key === "title" || key === "client" || key === "status" ? "asc" : "desc" },
    );
  };
  const sortHead = (c: (typeof SORTS)[number]) => {
    const on = sort.key === c.key;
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
  const sortedAs = [...SORTS, ...SORTS_END].find((c) => c.key === sort.key)!;
  // The phone "Sort by": picking the field it's already on keeps its order; the arrow flips it.
  const pickSort = (key: SortKey) => {
    if (key === sort.key) setSorted(true);
    else sortBy(key);
  };
  const flipSort = () => {
    setSorted(true);
    setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }));
  };
  // Empty statuses stay out of the way, unless one is the current filter.
  const filters = [
    { key: "all" as Filter, label: "All", n: quotes.length },
    ...STATUSES.flatMap((s) => {
      const pill = { key: s as Filter, label: STATUS_LABEL[s], n: count(s) };
      return s === "accepted"
        ? [pill, { key: "paid" as Filter, label: PAID, n: count("paid") }]
        : [pill];
    }),
  ].filter((f) => f.key === "all" || f.n > 0 || f.key === filter);
  const waiting = count("sent");

  return (
    <div className="cw ql">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Quotes</h1>
          <p className="cw-lede">
            {loading && quotes.length === 0
              ? "Loading quotes…"
              : `${quotes.length} ${quotes.length === 1 ? "quote" : "quotes"}${
                  waiting ? `, ${waiting} waiting on a reply` : ""
                }${
                  // A filter changes what's listed: say how many show, so it's announced.
                  filter === "all"
                    ? ""
                    : `. ${shown.length} ${filters.find((f) => f.key === filter)?.label ?? ""} shown`
                }`}
          </p>
        </div>
        <div className="cw-head-actions">
          <button
            type="button"
            className="rd-btn rd-btn-primary cw-btn"
            aria-haspopup="dialog"
            onClick={() => setCreating(null)}
          >
            <LuPlus aria-hidden="true" /> New quote
          </button>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
            onClick={() => {
              if (!loading) void load();
            }}
            aria-label="Refresh"
            aria-disabled={loading || undefined}
          >
            <LuRefreshCw aria-hidden="true" className={loading ? "cw-spin" : undefined} />
          </button>
        </div>
      </header>

      {/* Always mounted, so a sort or a filter is heard even when the list empties. */}
      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorted &&
          `Sorted by ${sortedAs.label.toLowerCase()}, ${
            sort.dir === "asc" ? sortedAs.asc : sortedAs.desc
          }.`}
      </p>
      <p className="sr-only" role="status">
        {filter !== "all" &&
          `${shown.length} ${filters.find((f) => f.key === filter)?.label ?? ""} shown.`}
      </p>

      {error && (
        <div className="cw-alert" role="alert">
          <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
          <p>Quotes couldn&apos;t load. {error}</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => void load()}
          >
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {quotes.length > 0 && (
        <div className="dash-pills" role="group" aria-label="Show quotes">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              className="dash-pill"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="dash-pill-n">{f.n}</span>
            </button>
          ))}
        </div>
      )}
      {quotes.length > 1 && (
        <SortBar
          choices={[...SORTS, ...SORTS_END]}
          sortKey={sort.key}
          dir={sort.dir}
          onPick={pickSort}
          onFlip={flipSort}
          theme={theme === "dark" ? "dark" : "light"}
        />
      )}

      {loading && quotes.length === 0 ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : quotes.length === 0 && !error ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuFilePlus2 />
          </span>
          <p className="cw-empty-title">No quotes yet</p>
          <p className="cw-meta">Start one here, or from a brief in Client work.</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            aria-haspopup="dialog"
            onClick={() => setCreating(null)}
          >
            <LuPlus aria-hidden="true" /> New quote
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <p className="cw-empty-title">No quotes in this view</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => setFilter("all")}
          >
            Show all
          </button>
        </div>
      ) : (
        <div className="cw-list">
          {/* Column names that sort the list; "Next" is a to-do, not something to sort by. */}
          <div className="cw-cols ql-cols" role="group" aria-label="Sort quotes">
            {SORTS.map(sortHead)}
            <span aria-hidden="true">Next</span>
            {SORTS_END.map(sortHead)}
          </div>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list">
            {shown.map((q) => {
              const next = nextStep(q);
              const paid = q.totalMinor > 0 ? Math.min(1, q.paidMinor / q.totalMinor) : 0;
              const when = lastChange(q);
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    className="cw-row ql-row"
                    aria-haspopup="dialog"
                    onClick={() => setOpenId(q.id)}
                  >
                    <span className="cw-who">
                      <span className="ql-icon" aria-hidden="true">
                        <LuFileText />
                      </span>
                      <span className="cw-who-text">
                        <span className="cw-name">{q.title || "Untitled quote"}</span>
                        <span className="cw-meta ql-ref">
                          {q.quoteNumber}
                          <span className="ql-sub">
                            <span aria-hidden="true"> · </span>
                            {q.clientName}
                            <span aria-hidden="true"> · </span>
                            {money(q.totalMinor, q.currency)}
                            {q.paidMinor > 0 && !q.complete && (
                              <>
                                <span aria-hidden="true"> · </span>
                                {money(q.paidMinor, q.currency)} paid
                              </>
                            )}
                          </span>
                        </span>
                      </span>
                    </span>
                    <span className="cw-cell">
                      <span className="sr-only">, for </span>
                      {q.clientName}
                    </span>
                    <span className="cw-cell ql-num">
                      <span className="sr-only">, total </span>
                      {money(q.totalMinor, q.currency)}
                    </span>
                    <span className="cw-cell ql-paid">
                      <span className="sr-only">, paid </span>
                      {money(q.paidMinor, q.currency)}
                      <span className="ql-track" aria-hidden="true">
                        <span className="ql-fill" style={{ transform: `scaleX(${paid})` }} />
                      </span>
                    </span>
                    <span className="cw-cell ql-next" data-tone={next.tone}>
                      <span className="sr-only">, </span>
                      {next.text}
                    </span>
                    <span className="ql-next-m cw-meta" data-tone={next.tone}>
                      <span className="sr-only">, </span>
                      {next.text}
                    </span>
                    <span className="cw-status" data-tone={paidInFull(q) ? "ok" : TONE[q.status]}>
                      <span className="sr-only">, </span>
                      {paidInFull(q) ? PAID : STATUS_LABEL[q.status]}
                    </span>
                    <span className="cw-cell cw-date">
                      {when && (
                        <>
                          <span className="sr-only">, last change </span>
                          {shortDate(when)}
                        </>
                      )}
                    </span>
                    <LuChevronRight className="cw-go" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {openId && (
        <QuoteWorkspace
          key={openId}
          id={openId}
          theme={theme}
          onBack={() => {
            setOpenId(null);
            void load();
          }}
        />
      )}
      {creating !== undefined && (
        <NewQuoteDrawer
          theme={theme}
          initial={creating ?? undefined}
          onClose={() => {
            setCreating(undefined);
            // A send that saved the quote (even one whose email failed) leaves
            // no unsaved changes, so closing must still show it in the list.
            void load();
          }}
          onSaved={(id) => {
            setCreating(undefined);
            setOpenId(id);
            toast.success("Quote saved.");
            void load();
          }}
        />
      )}
    </div>
  );
}
