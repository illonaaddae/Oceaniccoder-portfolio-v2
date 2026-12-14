import { useCallback, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuArchive,
  LuArchiveRestore,
  LuBanknote,
  LuCalendar,
  LuCalendarCheck,
  LuChevronRight,
  LuCircleCheck,
  LuClock,
  LuCopy,
  LuCreditCard,
  LuFileText,
  LuFingerprint,
  LuHash,
  LuInfo,
  LuLandmark,
  LuMail,
  LuPercent,
  LuReceipt,
  LuRadioTower,
  LuSmartphone,
  LuStickyNote,
  LuUser,
  LuUserCheck,
  LuWallet,
} from "react-icons/lu";
import type { Payment } from "@/services/api/payments";
import { quoteAdmin } from "@/services/api/quotes";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { useConfirm } from "../ConfirmContext";
import { DetailDrawer, DrawerSection } from "../shell/DetailDrawer";
import { useDash } from "../shell/DashContext";
import { usePaymentsFeed } from "./Payments/usePaymentsFeed";
import { canArchive, type DisplayStatus } from "./Payments/paymentStatus";
import {
  FILTER_LABELS,
  METHOD_OPTIONS,
  STATUS_LABEL,
  computeKpis,
  inFilter,
  matchesSearch,
  methodLabel,
  momoNetworkLabel,
  receivedAt,
  toRows,
  type MethodFilter,
  type PaymentFilter,
  type PaymentRow,
} from "./Payments/paymentView";
import { formatMoney } from "./shared/money";
import {
  Alert,
  DrawerSummary,
  Facts,
  type Fact,
  Kpi,
  KpiRow,
  MoneyLines,
  OrNone,
  Pills,
  RefreshButton,
  SearchBox,
  clockTime,
  dateTime,
  focusNext,
  shortDate,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Payments/payments.css";

const PAGE_SIZE = 15;
const FILTERS: PaymentFilter[] = ["all", "paid", "pending", "failed", "abandoned", "archived"];

/** The status dot's colour. Abandoned, duplicate and refunded aren't alarms. */
const TONE: Record<DisplayStatus, string | undefined> = {
  paid: "ok",
  pending: "warn",
  failed: "danger",
  abandoned: undefined,
  duplicate: undefined,
  refunded: undefined,
};

const METHOD_ICON: Record<string, IconType> = {
  card: LuCreditCard,
  momo: LuSmartphone,
  bank: LuLandmark,
  apple_pay: LuWallet,
  cash: LuBanknote,
};
const methodIcon = (m: string) => METHOD_ICON[m] ?? LuCreditCard;
const SHORT_METHOD: Record<string, string> = { momo: "MoMo", bank: "Bank" };

type SortKey = "client" | "amount" | "status" | "date";
const COLS: SortCol<SortKey>[] = [
  { key: "client", label: "Client", asc: "A to Z", desc: "Z to A" },
  { key: "amount", label: "Amount", num: true, asc: "lowest first", desc: "highest first" },
  { key: "status", label: "Status", asc: "paid first", desc: "paid last" },
  { key: "date", label: "Date", asc: "oldest first", desc: "newest first" },
];
const STATUS_RANK: Record<DisplayStatus, number> = {
  paid: 0,
  pending: 1,
  failed: 2,
  abandoned: 3,
  duplicate: 4,
  refunded: 5,
};
function compare(a: PaymentRow, b: PaymentRow, key: SortKey): number {
  switch (key) {
    case "client":
      return a.payment.clientName.localeCompare(b.payment.clientName);
    // Mixed currencies sort by the figure alone.
    case "amount":
      return a.payment.amount - b.payment.amount;
    case "status":
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "date":
      return receivedAt(a.payment).localeCompare(receivedAt(b.payment));
  }
}

/** What a row and its drawer are called: the Paystack reference, else the invoice number. */
const nameOf = (p: Payment) => p.paystackReference || p.invoiceNumber;

/** "INV-2026-0042" or "Q-2026-0001 · deposit". */
function forLabel(p: Payment): string {
  if (p.quoteNumber) return `${p.quoteNumber}${p.stageId ? ` · ${p.stageId}` : ""}`;
  return p.invoiceNumber;
}

/** Why a payment can't be archived, or nothing when it can. */
function keptReason(row: PaymentRow): string | null {
  if (row.archived || canArchive(row.payment)) return null;
  return row.status === "paid"
    ? "Paid payments stay on record and can't be archived."
    : "Money was taken on this payment (refund or follow-up owed), so it stays on record.";
}

interface PaymentsTabProps {
  theme: "light" | "dark";
  /** Opens a quote in the Quotes tab, same handoff as the Invoices tab. */
  onOpenQuote?: (quoteId: string) => void;
}

type ArchiveResponse = { payment: { id: string; archivedAt: string | null } };

/**
 * Payments: totals, then every payment and checkout attempt, newest first.
 * Each opens in the side drawer with everything stored on it.
 */
export default function PaymentsTab({ theme, onOpenQuote }: PaymentsTabProps) {
  const confirm = useConfirm();
  const { toast } = useDash();
  const feed = usePaymentsFeed();
  const { payments, setPayments } = feed;
  const [filter, setFilter] = useState<PaymentFilter>("all");
  const [method, setMethod] = useState<MethodFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const archiveBtn = useRef<HTMLButtonElement>(null);
  const restoreBtn = useRef<HTMLButtonElement>(null);

  // Abandonment depends on the clock, so derive again whenever the list reloads.
  const rows = useMemo(
    () => toRows(payments, (feed.updatedAt ?? new Date()).getTime()),
    [payments, feed.updatedAt],
  );
  const kpis = useMemo(
    () => computeKpis(rows, feed.updatedAt ?? new Date()),
    [rows, feed.updatedAt],
  );
  const searched = useMemo(
    () =>
      rows.filter(
        (r) =>
          (method === "all" || r.payment.method === method) && matchesSearch(r.payment, search),
      ),
    [rows, method, search],
  );
  const filtered = useMemo(() => searched.filter((r) => inFilter(r, filter)), [searched, filter]);

  // Pagination is read below; the sort hook resets it through this ref.
  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare,
    initial: { key: "date", dir: "desc" },
    startsAsc: ["client", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const withPageReset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const changeFilter = withPageReset(setFilter);
  const changeMethod = withPageReset(setMethod);
  const changeSearch = withPageReset(setSearch);

  const applyArchive = (res: ArchiveResponse) =>
    setPayments((prev: Payment[]) =>
      prev.map((p) =>
        p.$id === res.payment.id ? { ...p, archivedAt: res.payment.archivedAt } : p,
      ),
    );

  const archive = async (p: Payment) => {
    const ok = await confirm({
      message: "Archive this payment attempt?",
      description:
        "It moves to the Archived filter and stops counting in the totals. You can restore it at any time.",
      confirmLabel: "Archive",
    });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    try {
      applyArchive(await quoteAdmin<ArchiveResponse>("archivePayment", { id: p.$id }));
      toast.success(`Archived ${nameOf(p)}.`);
      focusNext(restoreBtn);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't archive the payment.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (p: Payment) => {
    setBusy(true);
    setActionError(null);
    try {
      applyArchive(await quoteAdmin<ArchiveResponse>("restorePayment", { id: p.$id }));
      toast.success(`Restored ${nameOf(p)}.`);
      focusNext(archiveBtn);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't restore the payment.");
    } finally {
      setBusy(false);
    }
  };

  const copyReference = async (ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      toast.success(`Copied ${ref}.`);
    } catch {
      setActionError("Couldn't copy to the clipboard. Select the reference instead.");
    }
  };

  const count = (f: PaymentFilter) => searched.filter((r) => inFilter(r, f)).length;
  const rate = kpis.successRate === null ? "None yet" : `${Math.round(kpis.successRate * 100)}%`;
  const firstLoad = feed.loading && !feed.updatedAt;
  const live = rows.filter((r) => !r.archived && r.status !== "abandoned");
  const narrowed = filter !== "all" || method !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const open = openId ? rows.find((r) => r.payment.$id === openId) : undefined;

  const openRow = (id: string) => {
    setOpenId(id);
    setActionError(null);
  };

  return (
    <div className="cw lp pm">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Payments</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading payments…"
              : `${live.length} ${live.length === 1 ? "payment" : "payments"}${
                  kpis.awaitingCount ? `, ${kpis.awaitingCount} awaiting payment` : ""
                }`}
          </p>
          {feed.updatedAt && (
            <p className="cw-meta lp-updated">
              {feed.stale
                ? `Couldn't refresh. Last updated ${clockTime(feed.updatedAt)}`
                : `Updated ${clockTime(feed.updatedAt)}`}
            </p>
          )}
        </div>
        <div className="cw-head-actions">
          <RefreshButton loading={feed.loading} onRefresh={feed.refresh} />
        </div>
      </header>

      {/* Always mounted, so a sort or a search is heard even when the list empties. */}
      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {feed.error && <Alert onDismiss={feed.clearError}>{feed.error}</Alert>}

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuCalendarCheck} label="Received this month" money>
          <MoneyLines totals={kpis.thisMonth} />
        </Kpi>
        <Kpi icon={LuWallet} label="Received all time" money>
          <MoneyLines totals={kpis.allTime} />
        </Kpi>
        <Kpi
          icon={LuClock}
          label="Awaiting payment"
          tone={kpis.awaitingCount ? "warn" : undefined}
          sub={<MoneyLines totals={kpis.awaiting} />}
        >
          {kpis.awaitingCount}
        </Kpi>
        <Kpi icon={LuPercent} label="Success rate" sub="Paid out of paid, failed and abandoned">
          {rate}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show payments"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search payments"
          value={search}
          onChange={changeSearch}
          placeholder="Client, email, reference, invoice or quote number"
        />
        <div className="lp-filter">
          <CustomSelect
            value={method}
            onChange={(v) => changeMethod(v as MethodFilter)}
            options={METHOD_OPTIONS}
            theme={theme}
            ariaLabel="Method"
          />
        </div>
        {sorting.bar}
      </div>

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuCreditCard />
          </span>
          <p className="cw-empty-title">
            {payments.length === 0
              ? "No payments yet"
              : search || method !== "all"
                ? "No payments match your search"
                : filter === "all"
                  ? "Nothing here"
                  : `No ${FILTER_LABELS[filter].toLowerCase()} payments`}
          </p>
          {(payments.length === 0 || (filter === "all" && !search && method === "all")) && (
            <p className="cw-meta">
              {payments.length === 0
                ? "They appear here when a client starts a checkout."
                : "Abandoned and archived attempts are under their own filters."}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols pm-cols" role="group" aria-label="Sort payments">
              {sorting.head("client")}
              <span className="lp-col" aria-hidden="true">
                For
              </span>
              <span className="lp-col" aria-hidden="true">
                Method
              </span>
              {sorting.head("amount")}
              {sorting.head("status")}
              {sorting.head("date")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Payments">
              {pageItems.map((r) => {
                const p = r.payment;
                const Icon = methodIcon(p.method);
                const network = momoNetworkLabel(p);
                // Phones: the network alone ("MTN MoMo") or a short name keeps the line readable.
                const short = network ?? SHORT_METHOD[p.method] ?? methodLabel(p.method);
                return (
                  <li key={p.$id}>
                    <button
                      type="button"
                      className="cw-row lp-row pm-row"
                      aria-haspopup="dialog"
                      onClick={() => openRow(p.$id)}
                    >
                      <span className="cw-who">
                        <span className="ql-icon" aria-hidden="true">
                          <Icon />
                        </span>
                        <span className="cw-who-text">
                          <span className="cw-name">{p.clientName}</span>
                          <span className="cw-meta">
                            {/* Phones have no For, Method or Date columns: they lead this line. */}
                            <span className="lp-phone">
                              <span className="sr-only">, </span>
                              {shortDate(receivedAt(p))} · {short} · {forLabel(p)}
                            </span>
                            <span className="pm-email">
                              <span className="sr-only">, </span>
                              {p.clientEmail}
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className="cw-cell">
                        <span className="sr-only">, for </span>
                        {forLabel(p)}
                      </span>
                      <span className="cw-cell pm-how">
                        <span className="sr-only">, method </span>
                        {methodLabel(p.method)}
                        {network && (
                          <span className="cw-meta">
                            <span className="sr-only">, </span>
                            {network}
                          </span>
                        )}
                      </span>
                      <span className="lp-amt">
                        <span className="sr-only">, amount </span>
                        {formatMoney(p.amount, p.currency)}
                      </span>
                      <span
                        className="cw-status"
                        data-tone={r.archived ? undefined : TONE[r.status]}
                      >
                        <span className="sr-only">, status </span>
                        {r.archived ? "Archived" : STATUS_LABEL[r.status]}
                      </span>
                      <span className="cw-cell cw-date lp-date">
                        <span className="sr-only">, </span>
                        {shortDate(receivedAt(p))}
                      </span>
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}

      <DetailDrawer
        open={!!open}
        onClose={() => setOpenId(null)}
        theme={theme}
        lead={open && <MethodChip method={open.payment.method} />}
        title={open ? nameOf(open.payment) : undefined}
        subtitle={open && `${open.payment.clientName} · ${forLabel(open.payment)}`}
        footer={
          open && (
            <>
              {open.payment.quoteId && onOpenQuote && (
                <button
                  type="button"
                  className="rd-btn rd-btn-primary cw-btn"
                  onClick={() => {
                    const id = open.payment.quoteId!;
                    setOpenId(null);
                    onOpenQuote(id);
                  }}
                >
                  <LuFileText aria-hidden="true" /> Open quote
                </button>
              )}
              {open.payment.paystackReference && (
                <button
                  type="button"
                  className="rd-btn rd-btn-secondary cw-btn"
                  onClick={() => void copyReference(open.payment.paystackReference!)}
                >
                  <LuCopy aria-hidden="true" /> Copy reference
                </button>
              )}
              {open.archived ? (
                <button
                  ref={restoreBtn}
                  type="button"
                  className="rd-btn rd-btn-secondary cw-btn lp-end"
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (!busy) void restore(open.payment);
                  }}
                >
                  <LuArchiveRestore aria-hidden="true" /> Restore
                </button>
              ) : (
                canArchive(open.payment) && (
                  <button
                    ref={archiveBtn}
                    type="button"
                    className="cw-delete lp-end"
                    aria-disabled={busy || undefined}
                    onClick={() => {
                      if (!busy) void archive(open.payment);
                    }}
                  >
                    <LuArchive aria-hidden="true" /> Archive
                  </button>
                )
              )}
            </>
          )
        }
      >
        {open && (
          <PaymentBody row={open} error={actionError} onDismiss={() => setActionError(null)} />
        )}
      </DetailDrawer>
    </div>
  );
}

function MethodChip({ method }: { method: string }) {
  const Icon = methodIcon(method);
  return (
    <span className="qw-chip" aria-hidden="true">
      <Icon />
    </span>
  );
}

/** Everything stored on one payment, in the drawer. */
function PaymentBody({
  row,
  error,
  onDismiss,
}: {
  row: PaymentRow;
  error: string | null;
  onDismiss: () => void;
}) {
  const p = row.payment;
  const network = momoNetworkLabel(p);
  const kept = keptReason(row);
  const when = p.paidAt ? `Paid ${dateTime(p.paidAt)}` : `Started ${dateTime(p.$createdAt)}`;
  // Only what's stored: empty boxes are noise. The network marker on the note
  // ("network:mtn") is already shown under Method.
  const note = p.note && !p.note.startsWith("network:") ? p.note : "";
  const maybe: (Fact | false | "" | null | undefined)[] = [
    p.channel && { icon: LuRadioTower, label: "Channel", value: p.channel },
    p.paystackId && { icon: LuHash, label: "Paystack ID", value: p.paystackId },
    p.paystackReference && {
      icon: LuHash,
      label: "Reference",
      value: <span className="lp-mono">{p.paystackReference}</span>,
    },
    note && { icon: LuStickyNote, label: "Note", value: note },
    p.recordedBy && { icon: LuUserCheck, label: "Recorded by", value: p.recordedBy },
    // The derived state, not the raw field: a stray archivedAt on a row holding
    // money (an archive that raced the webhook) isn't shown.
    row.archived && {
      icon: LuArchive,
      label: "Archived",
      value: <OrNone value={dateTime(p.archivedAt)} />,
    },
  ];
  const record = maybe.filter((f): f is Fact => Boolean(f));
  return (
    <>
      <DrawerSummary figure={formatMoney(p.amount, p.currency)}>
        <span className="cw-status" data-tone={TONE[row.status]}>
          {STATUS_LABEL[row.status]}
        </span>
        {row.archived && <span className="cw-status">Archived</span>}
        <span className="cw-meta">{when}</span>
      </DrawerSummary>
      {error && (
        <Alert focus onDismiss={onDismiss}>
          {error}
        </Alert>
      )}
      {kept && (
        <p className="lp-note">
          <LuInfo aria-hidden="true" />
          {kept}
        </p>
      )}
      <DrawerSection icon={LuReceipt} title="Payment">
        <Facts
          label={`Payment details for ${nameOf(p)}`}
          facts={[
            { icon: LuUser, label: "Client", value: p.clientName },
            {
              icon: LuMail,
              label: "Email",
              value: p.clientEmail ? (
                <a className="lp-link" href={`mailto:${p.clientEmail}`}>
                  {p.clientEmail}
                </a>
              ) : (
                <OrNone none="not given" />
              ),
            },
            { icon: LuReceipt, label: "Invoice", value: <OrNone value={p.invoiceNumber} /> },
            ...(p.quoteNumber
              ? [
                  {
                    icon: LuFileText,
                    label: "Quote",
                    value: `${p.quoteNumber}${p.stageId ? ` · ${p.stageId}` : ""}`,
                  },
                ]
              : []),
            {
              icon: methodIcon(p.method),
              label: "Method",
              value: `${methodLabel(p.method)}${network ? ` · ${network}` : ""}`,
            },
            {
              icon: LuCalendar,
              label: "Started",
              value: <OrNone value={dateTime(p.$createdAt)} />,
            },
            {
              icon: LuCircleCheck,
              label: "Paid",
              value: <OrNone value={dateTime(p.paidAt)} none="not yet" />,
            },
          ]}
        />
      </DrawerSection>
      {record.length > 0 && (
        <DrawerSection icon={LuFingerprint} title="Record">
          <Facts label={`Record details for ${nameOf(p)}`} facts={record} />
        </DrawerSection>
      )}
    </>
  );
}
