import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuArchive,
  LuArchiveRestore,
  LuArrowDown,
  LuArrowUp,
  LuChevronRight,
  LuCircleCheck,
  LuClock,
  LuCopy,
  LuExternalLink,
  LuFileText,
  LuReceipt,
  LuRefreshCw,
  LuSearch,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import { getInvoices, updateInvoice } from "@/services/api/invoices";
import { createPayment, getPaymentsForInvoice } from "@/services/api/payments";
import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "@/services/api/adminHeaders";
import type { Invoice } from "@/types";
import type { QuoteSummary } from "@/types/quote";
import { quoteAdmin } from "@/services/api/quotes";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { useConfirm } from "../ConfirmContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { SortBar } from "../shell/SortBar";
import { useDash } from "../shell/DashContext";
import { cedisFirst, formatMoney, type CurrencyTotals } from "./shared/money";
import { invoiceBalance } from "./Analytics/metrics/revenue";
import {
  AccessSection,
  DrawerAlert,
  INVOICE_STATUS_LABEL,
  InvoiceBody,
  InvoiceSummary,
  MarkPaidForm,
  STATUS_TONE,
  forLabel,
  type ManualPaymentMethod,
  type PayCheck,
} from "./Invoices/InvoiceDrawer";
import {
  INVOICE_FILTER_LABELS,
  SOURCE_OPTIONS,
  computeInvoiceKpis,
  inInvoiceFilter,
  inSource,
  matchesInvoiceSearch,
  parseItems,
  quoteRows,
  toInvoiceRows,
  type InvoiceFilter,
  type InvoiceRow,
  type InvoiceStatus,
  type QuoteInvoiceRow,
  type SourceFilter,
} from "./Invoices/invoiceView";
import "./Overview/overview.css";
import "./ClientWork/clientWork.css";
import "./Quotes/quotes.css";
import "./Invoices/invoices.css";

const PAGE_SIZE = 15;
const FILTERS: InvoiceFilter[] = ["all", "draft", "due", "overdue", "paid", "archived"];

// Only for the payment confirmation email payload; the tab shows "GHS 500.00".
const CURRENCY_SYMBOLS: Record<string, string> = {
  GHS: "₵",
  USD: "$",
  EUR: "€",
  GBP: "£",
  NGN: "₦",
  KES: "KSh",
};

type ArchiveResponse = { invoice: { id: string; archivedAt: string | null } };

type SortKey = "number" | "client" | "due" | "amount" | "status" | "issued";
type Sort = { key: SortKey; dir: "asc" | "desc" };
/** What the header says, and how a sort by it reads aloud. */
const SORTS: { key: SortKey; label: string; num?: boolean; asc: string; desc: string }[] = [
  { key: "number", label: "Invoice", asc: "A to Z", desc: "Z to A" },
  { key: "client", label: "Client", asc: "A to Z", desc: "Z to A" },
  { key: "due", label: "Due", asc: "soonest first", desc: "latest first" },
  { key: "amount", label: "Amount", num: true, asc: "lowest first", desc: "highest first" },
  { key: "status", label: "Status", asc: "draft first", desc: "paid first" },
  { key: "issued", label: "Issued", asc: "oldest first", desc: "newest first" },
];
// Names, due dates and status start at the top; amounts and issue dates start biggest or newest.
const STARTS_ASC: SortKey[] = ["number", "client", "due", "status"];
const STATUS_RANK: Record<InvoiceStatus, number> = { draft: 0, due: 1, overdue: 2, paid: 3 };
// The same date the list is ordered by when it loads.
const issuedKey = (r: InvoiceRow) => r.issuedAt || r.paidAt || r.dueAt || "";
function compare(a: InvoiceRow, b: InvoiceRow, key: SortKey): number {
  switch (key) {
    case "number":
      return a.number.localeCompare(b.number, "en", { numeric: true });
    case "client":
      return a.clientName.localeCompare(b.clientName);
    // No due date sorts after every date.
    case "due":
      return (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");
    // Mixed currencies sort by the figure alone.
    case "amount":
      return a.amount - b.amount;
    case "status":
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "issued":
      return issuedKey(a).localeCompare(issuedKey(b));
  }
}

/** "12 Dec" in Accra, with the year only when it isn't this one. */
function shortDate(iso: string | null) {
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

/** The value, once it has stopped changing for `ms` (so typing isn't read out per key). */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** One money line per currency, "0.00" when there is nothing. */
function MoneyLines({ totals }: { totals: CurrencyTotals }) {
  if (totals.length === 0) return <span className="il-kpi-line">0.00</span>;
  return (
    <>
      {cedisFirst(totals).map((t) => (
        <span key={t.currency} className="il-kpi-line" data-minor={t.minor || undefined}>
          {formatMoney(t.amount, t.currency)}
        </span>
      ))}
    </>
  );
}

function Kpi({
  icon: Icon,
  label,
  tone,
  children,
  sub,
}: {
  icon: IconType;
  label: string;
  tone?: "danger" | "warn";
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
        <span className="ov-step-value il-kpi-value" data-money="">
          {children}
        </span>
        {sub && <span className="ov-step-sub il-kpi-sub">{sub}</span>}
      </div>
    </li>
  );
}

/** An alert above the list, for what failed to load. */
function LoadAlert({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  return (
    <div className="cw-alert" role="alert">
      <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
      <p>{children}</p>
      <button type="button" className="cw-alert-x" aria-label="Dismiss" onClick={onDismiss}>
        <LuX aria-hidden="true" />
      </button>
    </div>
  );
}

interface InvoicesTabProps {
  theme: "light" | "dark";
  /** Opens a quote in the Quotes tab (quote invoices are managed there). */
  onOpenQuote?: (quoteId: string) => void;
}

/**
 * Invoices: totals, then a list of quote stage and one-off invoices. Each
 * opens in the side drawer with its details and actions.
 */
export default function InvoicesTab({ theme, onOpenQuote }: InvoicesTabProps) {
  const confirm = useConfirm();
  const { toast } = useDash();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quoteInvoices, setQuoteInvoices] = useState<QuoteInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [source, setSource] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const sourceLabelId = useId();
  const markPaidFormId = useId();

  // The open invoice, and what its actions have to say.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [payCheck, setPayCheck] = useState<PayCheck | null>(null);
  // Shown when the browser blocked the new tab: the preview to open, and the
  // client's own link to copy. Focus moves to its link so keyboard and screen
  // reader users land on it.
  const [blockedPayLink, setBlockedPayLink] = useState<{
    preview: string;
    href: string;
    number: string;
  } | null>(null);
  // eslint-disable-next-line no-undef -- DOM global type, not a runtime value
  const blockedPayLinkRef = useRef<HTMLAnchorElement>(null);
  const markPaidBtn = useRef<HTMLButtonElement>(null);
  const viewPayBtn = useRef<HTMLButtonElement>(null);
  const archiveBtn = useRef<HTMLButtonElement>(null);
  const restoreBtn = useRef<HTMLButtonElement>(null);

  const summaryRef = useRef<HTMLDivElement>(null);
  // What the drawer is doing, read out: "Checking payments…", "Saving…", done.
  const [drawerStatus, setDrawerStatus] = useState("");
  // The button an action swapped in (Archive ↔ Restore), or the summary once
  // Mark as paid has removed its button: focus goes there after the change.
  const focusAfter = (el: { current: { focus: () => void } | null }) =>
    requestAnimationFrame(() => el.current?.focus());
  useEffect(() => {
    if (blockedPayLink) blockedPayLinkRef.current?.focus();
  }, [blockedPayLink]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The two sources load independently: a failure in one shows its own
      // alert and leaves the other's invoices on screen.
      const [list, quotes] = await Promise.all([
        getInvoices().then(
          (rows) => {
            setInvoiceError(null);
            return rows;
          },
          (e: unknown) => {
            setInvoiceError(e instanceof Error ? e.message : "Couldn't load invoices.");
            return null;
          },
        ),
        quoteAdmin<{ quotes: QuoteSummary[] }>("list").then(
          (r) => {
            setQuoteError(null);
            return r.quotes;
          },
          (e: unknown) => {
            setQuoteError(e instanceof Error ? e.message : "Couldn't load quote invoices.");
            return [] as QuoteSummary[];
          },
        ),
      ]);
      // Keep what was on screen if the one-off list failed to reload.
      if (list) setInvoices(list);
      setQuoteInvoices(quoteRows(quotes));
      setUpdatedAt(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openRow = (key: string) => {
    setOpenKey(key);
    setActionError(null);
    setEmailError(null);
    setPaymentError(null);
    setPayCheck(null);
    setBlockedPayLink(null);
    setDrawerStatus("");
  };

  // Mark as paid, step one: read what is already recorded. Part of the
  // invoice may have come through the pay page; only the balance is recorded
  // here, or the ledger counts the part payment twice.
  const startMarkPaid = async (inv: Invoice) => {
    if (busy) return;
    setBusy(true);
    setPaymentError(null);
    setDrawerStatus("Checking the payments already recorded…");
    try {
      setPayCheck(invoiceBalance(inv, await getPaymentsForInvoice(inv.invoiceNumber)));
      setDrawerStatus("");
    } catch (err) {
      setDrawerStatus("");
      setPaymentError(
        `Couldn't check the payments already recorded for ${inv.invoiceNumber}: ` +
          `${err instanceof Error ? err.message : "unknown error"}. Nothing was changed; try again.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const cancelMarkPaid = () => {
    setPayCheck(null);
    // The form held focus; hand it back to the button that opened it.
    requestAnimationFrame(() => markPaidBtn.current?.focus());
  };

  // Step two: mark it paid, record the balance and email the client.
  const markPaid = async (inv: Invoice, check: PayCheck, method: ManualPaymentMethod) => {
    setBusy(true);
    setPaymentError(null);
    setEmailError(null);
    setDrawerStatus(`Marking ${inv.invoiceNumber} paid…`);
    try {
      await updateInvoice(inv.$id, { status: "paid" });
    } catch (err) {
      setDrawerStatus("");
      setActionError(
        `Couldn't mark ${inv.invoiceNumber} paid: ${err instanceof Error ? err.message : "unknown error"}.`,
      );
      setBusy(false);
      return;
    }
    try {
      // Audit log: a payment record for an invoice paid off-platform, with the
      // method chosen here. Payments made through /pay/ are recorded
      // server-side by /api/paystack-webhook, which reads the Paystack channel.
      try {
        if (check.balance > 0)
          await createPayment({
            invoiceNumber: inv.invoiceNumber,
            clientName: inv.clientName,
            clientEmail: inv.clientEmail,
            amount: check.balance,
            currency: inv.currency,
            method,
            paidAt: new Date().toISOString(),
            status: "success",
          });
      } catch (payErr) {
        // The invoice is already paid. Say so: a swallowed failure here leaves
        // it paid with no payment row, and the Payments tab under-reports.
        console.error("Failed to create payment record:", payErr);
        setPaymentError(
          `Invoice ${inv.invoiceNumber} was marked paid, but the payment record failed to save: ` +
            `${payErr instanceof Error ? payErr.message : "unknown error"}. ` +
            `It will be missing from the Payments tab. Re-run scripts/backfill-payments.mjs to repair.`,
        );
      }

      const items = parseItems(inv.items);
      const sym = CURRENCY_SYMBOLS[inv.currency] ?? inv.currency;
      try {
        const controller = new AbortController();
        const killTimer = window.setTimeout(() => controller.abort(), 30000);
        let emailRes: Response;
        try {
          emailRes = await fetch(apiUrl("/api/send-payment-confirmation"), {
            method: "POST",
            headers: await adminHeaders(),
            body: JSON.stringify({
              invoiceNumber: inv.invoiceNumber,
              clientName: inv.clientName,
              clientEmail: inv.clientEmail,
              items,
              total: inv.total,
              currency: inv.currency,
              currencySymbol: sym,
            }),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(killTimer);
        }
        if (!emailRes.ok) {
          const body = (await emailRes.json().catch(() => ({}))) as { error?: string };
          setEmailError(`Email failed (${emailRes.status}): ${body.error ?? "unknown error"}`);
        }
      } catch (emailErr) {
        setEmailError(
          emailErr instanceof Error && emailErr.name === "AbortError"
            ? "Email request timed out (server was starting up). The email may still be on its way; wait 30s and check the client's inbox before retrying."
            : `Email error: ${emailErr instanceof Error ? emailErr.message : "unknown"}`,
        );
      }

      setInvoices((prev) =>
        prev.map((i) => (i.$id === inv.$id ? { ...i, status: "paid" as Invoice["status"] } : i)),
      );
      setPayCheck(null);
      // The toast stays live over the drawer and announces it; saying it here too repeats it.
      setDrawerStatus("");
      toast.success(`Marked ${inv.invoiceNumber} paid.`);
      // Its button and form are gone now; land on the summary that says Paid.
      focusAfter(summaryRef);
    } finally {
      setBusy(false);
    }
  };

  // Archive replaces the old permanent delete: the row stays and can be restored.
  const setArchivedAt = (res: ArchiveResponse) =>
    setInvoices((prev) =>
      prev.map((i) =>
        i.$id === res.invoice.id ? { ...i, archivedAt: res.invoice.archivedAt } : i,
      ),
    );

  const handleArchive = async (inv: Invoice) => {
    const ok = await confirm({
      message: `Archive ${inv.invoiceNumber}?`,
      description:
        "It moves to the Archived filter and stops counting in the totals. You can restore it at any time.",
      confirmLabel: "Archive",
    });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    try {
      setArchivedAt(await quoteAdmin<ArchiveResponse>("archiveInvoice", { id: inv.$id }));
      toast.success(`Archived ${inv.invoiceNumber}.`);
      focusAfter(restoreBtn);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't archive the invoice.");
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (inv: Invoice) => {
    setBusy(true);
    setActionError(null);
    try {
      setArchivedAt(await quoteAdmin<ArchiveResponse>("restoreInvoice", { id: inv.$id }));
      toast.success(`Restored ${inv.invoiceNumber}.`);
      // Mark as paid comes back first; Archive if it can't be paid.
      focusAfter(inv.status === "paid" ? archiveBtn : markPaidBtn);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't restore the invoice.");
    } finally {
      setBusy(false);
    }
  };

  // Only the server can sign the pay link. The tab opens inside the click,
  // because Safari blocks a window.open that comes after an await. If the
  // browser blocked even that, the link is shown to open or copy by hand.
  // The tab is the admin preview (preview=admin): it checks the dashboard
  // session, so it never emails the client a code and takes no payment.
  const viewPayPage = async (inv: Invoice) => {
    const tab = window.open("", "_blank");
    setActionError(null);
    setBlockedPayLink(null);
    try {
      const { link } = await quoteAdmin<{ link: string }>("invoicePayLink", { id: inv.$id });
      const href = new URL(link, window.location.origin);
      const preview = new URL(href);
      preview.searchParams.set("preview", "admin");
      if (!tab) {
        setBlockedPayLink({ preview: preview.href, href: href.href, number: inv.invoiceNumber });
        return;
      }
      tab.opener = null;
      tab.location.href = preview.href;
    } catch (e) {
      tab?.close();
      setActionError(e instanceof Error ? e.message : "Couldn't open the pay page.");
    }
  };

  const handleResetAccess = async (inv: Invoice) => {
    const ok = await confirm({
      message: `Reset access to ${inv.invoiceNumber}?`,
      description: `Signs every browser out of this invoice. The link stays the same; opening it again needs a code sent to ${inv.clientEmail || "the client's email address"}.`,
      confirmLabel: "Reset access",
      variant: "neutral",
    });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    try {
      await quoteAdmin<{ ok: true }>("resetInvoiceAccess", { id: inv.$id });
      toast.success(`Reset access to ${inv.invoiceNumber}.`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Couldn't reset access to the invoice.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, done: string, failed: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      setActionError(failed);
    }
  };
  const copyNumber = (n: string) =>
    void copy(
      n,
      `Copied ${n}.`,
      "Couldn't copy to the clipboard. Select the invoice number instead.",
    );

  // Overdue depends on the clock, so derive again whenever the data reloads.
  const rows = useMemo(
    () => toInvoiceRows(invoices, quoteInvoices, updatedAt ?? new Date()),
    [invoices, quoteInvoices, updatedAt],
  );
  const kpis = useMemo(() => computeInvoiceKpis(rows), [rows]);
  const searched = useMemo(
    () => rows.filter((r) => inSource(r, source) && matchesInvoiceSearch(r, search)),
    [rows, source, search],
  );
  const [sort, setSort] = useState<Sort>({ key: "issued", dir: "desc" });
  // Only a sort she chose is announced, not the default on load.
  const [sorted, setSorted] = useState(false);
  const shown = useMemo(() => {
    const list = searched.filter((r) => inInvoiceFilter(r, filter));
    // Until she sorts, the rows keep the order they arrive in (newest first).
    if (!sorted) return list;
    const sign = sort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => sign * compare(a, b, sort.key));
  }, [searched, filter, sort, sorted]);
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);

  // usePagination only clamps the page; a new filter, search or sort starts at page 1.
  const withPageReset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const changeFilter = withPageReset(setFilter);
  const changeSource = withPageReset(setSource);
  const changeSearch = withPageReset(setSearch);

  const sortBy = (key: SortKey) => {
    const flip = sorted && sort.key === key;
    setSorted(true);
    setPage(1);
    setSort((s) =>
      flip
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: STARTS_ASC.includes(key) ? "asc" : "desc" },
    );
  };
  // The phone "Sort by": picking the same field keeps its order; the arrow flips it.
  const pickSort = (key: SortKey) => {
    if (sorted && sort.key === key) return;
    sortBy(key);
  };
  const flipSort = () => {
    setSorted(true);
    setPage(1);
    setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }));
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
  const sortedAs = SORTS.find((c) => c.key === sort.key)!;

  const count = (f: InvoiceFilter) => searched.filter((r) => inInvoiceFilter(r, f)).length;
  const firstLoad = loading && !updatedAt;
  const live = rows.filter((r) => !r.archived);
  const narrowed = filter !== "all" || source !== "all" || search.trim() !== "";
  const open = openKey ? rows.find((r) => r.key === openKey) : undefined;

  const shownCount = useDebounced(narrowed ? `${shown.length} shown` : "", 700);
  const lede = firstLoad
    ? "Loading invoices…"
    : `${live.length} ${live.length === 1 ? "invoice" : "invoices"}${
        kpis.overdueCount ? `, ${kpis.overdueCount} overdue` : ""
      }${narrowed ? `. ${shown.length} shown` : ""}`;

  return (
    <div className="cw il">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Invoices</h1>
          <p className="cw-lede">{lede}</p>
        </div>
        <div className="cw-head-actions">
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

      {/* Always mounted, so sorting and narrowing are heard even when the list empties. */}
      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorted &&
          `Sorted by ${sortedAs.label.toLowerCase()}, ${
            sort.dir === "asc" ? sortedAs.asc : sortedAs.desc
          }.`}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {invoiceError && (
        <LoadAlert onDismiss={() => setInvoiceError(null)}>
          One-off invoices couldn&apos;t load: {invoiceError}
        </LoadAlert>
      )}
      {quoteError && (
        <LoadAlert onDismiss={() => setQuoteError(null)}>
          Quote invoices couldn&apos;t load: {quoteError}
        </LoadAlert>
      )}

      <section className="ov-flow il-kpis" aria-labelledby="il-kpi-h">
        <h2 id="il-kpi-h" className="sr-only">
          Totals
        </h2>
        {firstLoad ? (
          <div className="il-kpi-skel" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="ov-skel" />
            ))}
          </div>
        ) : (
          // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
          <ol role="list">
            <Kpi icon={LuReceipt} label="Invoiced" sub="Sent invoices; drafts don't count">
              <MoneyLines totals={kpis.invoiced} />
            </Kpi>
            <Kpi icon={LuCircleCheck} label="Paid">
              <MoneyLines totals={kpis.paid} />
            </Kpi>
            <Kpi
              icon={LuClock}
              label="Outstanding"
              tone={kpis.outstandingCount ? "warn" : undefined}
              sub={<MoneyLines totals={kpis.outstanding} />}
            >
              {kpis.outstandingCount}
            </Kpi>
            <Kpi
              icon={LuTriangleAlert}
              label="Overdue"
              tone={kpis.overdueCount ? "danger" : undefined}
              sub={<MoneyLines totals={kpis.overdue} />}
            >
              {kpis.overdueCount}
            </Kpi>
          </ol>
        )}
      </section>

      <div className="dash-pills" role="group" aria-label="Show invoices">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className="dash-pill"
            aria-pressed={filter === f}
            onClick={() => changeFilter(f)}
          >
            {INVOICE_FILTER_LABELS[f]}
            <span className="dash-pill-n">{count(f)}</span>
          </button>
        ))}
      </div>

      <div className="il-tools">
        <label className="il-search">
          <span className="sr-only">Search invoices</span>
          <LuSearch aria-hidden="true" />
          <input
            type="search"
            className="dash-field"
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
            placeholder="Invoice number, client, email or quote number"
          />
        </label>
        <div className="il-source">
          <span id={sourceLabelId} className="sr-only">
            Source
          </span>
          <CustomSelect
            value={source}
            onChange={(v) => changeSource(v as SourceFilter)}
            options={SOURCE_OPTIONS}
            theme={theme}
            labelId={sourceLabelId}
          />
        </div>
        <SortBar
          choices={SORTS}
          sortKey={sort.key}
          dir={sort.dir}
          onPick={pickSort}
          onFlip={flipSort}
          theme={theme}
        />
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
            <LuReceipt />
          </span>
          <p className="cw-empty-title">
            {rows.length === 0
              ? "No invoices yet"
              : search || source !== "all"
                ? "No invoices match your search"
                : filter === "all"
                  ? "Nothing here"
                  : `No ${INVOICE_FILTER_LABELS[filter].toLowerCase()} invoices`}
          </p>
          {(rows.length === 0 || (filter === "all" && !search && source === "all")) && (
            <p className="cw-meta">
              {rows.length === 0
                ? "They appear here when you send a quote or a one-off invoice."
                : "Archived invoices are under their own filter."}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            {/* Column names that sort the list. */}
            <div className="cw-cols il-cols" role="group" aria-label="Sort invoices">
              {SORTS.map(sortHead)}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Invoices">
              {pageItems.map((r) => (
                <li key={r.key}>
                  <button
                    type="button"
                    className="cw-row il-row"
                    aria-haspopup="dialog"
                    onClick={() => openRow(r.key)}
                  >
                    <span className="cw-who">
                      <span className="ql-icon" aria-hidden="true">
                        {r.kind === "quote" ? <LuFileText /> : <LuReceipt />}
                      </span>
                      <span className="cw-who-text">
                        <span className="cw-name">{r.number}</span>
                        <span className="cw-meta il-for">
                          {/* Phones have no Client column: the name leads this line. */}
                          <span className="il-sub">
                            <span className="sr-only">, </span>
                            {r.clientName}
                            <span aria-hidden="true"> · </span>
                          </span>
                          <span className="sr-only">, for </span>
                          <span>{forLabel(r)}</span>
                        </span>
                      </span>
                    </span>
                    <span className="cw-cell il-client">
                      <span className="sr-only">, client </span>
                      {r.clientName}
                    </span>
                    <span className="cw-cell il-due">
                      <span className="sr-only">, due </span>
                      {shortDate(r.dueAt) || (
                        <>
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">no date</span>
                        </>
                      )}
                    </span>
                    <span className="il-amt">
                      <span className="sr-only">, amount </span>
                      {formatMoney(r.amount, r.currency)}
                    </span>
                    <span
                      className="cw-status"
                      data-tone={r.archived ? undefined : STATUS_TONE[r.status]}
                    >
                      <span className="sr-only">, status </span>
                      {r.archived ? "Archived" : INVOICE_STATUS_LABEL[r.status]}
                    </span>
                    <span className="cw-cell cw-date">
                      {r.issuedAt && (
                        <>
                          <span className="sr-only">, issued </span>
                          {shortDate(r.issuedAt)}
                        </>
                      )}
                    </span>
                    <LuChevronRight className="cw-go" aria-hidden="true" />
                  </button>
                </li>
              ))}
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
        onClose={() => setOpenKey(null)}
        theme={theme}
        lead={
          open && (
            <span className="qw-chip" aria-hidden="true">
              {open.kind === "quote" ? <LuFileText /> : <LuReceipt />}
            </span>
          )
        }
        title={open?.number}
        subtitle={open && `${open.clientName} · ${forLabel(open)}`}
        footer={
          open &&
          (open.kind === "quote" ? (
            <>
              {onOpenQuote && (
                <button
                  type="button"
                  className="rd-btn rd-btn-primary cw-btn"
                  onClick={() => {
                    setOpenKey(null);
                    onOpenQuote(open.stage.quoteId);
                  }}
                >
                  <LuFileText aria-hidden="true" /> Open quote
                </button>
              )}
              <button
                type="button"
                className="rd-btn rd-btn-secondary cw-btn"
                onClick={() => copyNumber(open.number)}
              >
                <LuCopy aria-hidden="true" /> Copy invoice number
              </button>
            </>
          ) : (
            <>
              {/* Mark as paid stays hidden on archived invoices: restore first. */}
              {open.status !== "paid" && !open.archived && (
                <button
                  ref={markPaidBtn}
                  type="button"
                  className="rd-btn rd-btn-primary cw-btn"
                  aria-expanded={!!payCheck}
                  aria-controls={payCheck ? markPaidFormId : undefined}
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (busy) return;
                    if (payCheck) cancelMarkPaid();
                    else void startMarkPaid(open.invoice);
                  }}
                >
                  <LuCircleCheck aria-hidden="true" /> Mark as paid
                </button>
              )}
              <button
                ref={viewPayBtn}
                type="button"
                className="rd-btn rd-btn-secondary cw-btn"
                onClick={() => void viewPayPage(open.invoice)}
              >
                <LuExternalLink aria-hidden="true" /> View pay page
              </button>
              <button
                type="button"
                className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
                aria-label="Copy invoice number"
                title="Copy invoice number"
                onClick={() => copyNumber(open.number)}
              >
                <LuCopy aria-hidden="true" />
              </button>
              {open.archived ? (
                <button
                  ref={restoreBtn}
                  type="button"
                  className="rd-btn rd-btn-secondary cw-btn il-end"
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (!busy) void handleRestore(open.invoice);
                  }}
                >
                  <LuArchiveRestore aria-hidden="true" /> Restore
                </button>
              ) : (
                // Paid invoices are money received: no archive (the server refuses too).
                open.status !== "paid" && (
                  <button
                    ref={archiveBtn}
                    type="button"
                    className="cw-delete il-end"
                    aria-disabled={busy || undefined}
                    onClick={() => {
                      if (!busy) void handleArchive(open.invoice);
                    }}
                  >
                    <LuArchive aria-hidden="true" /> Archive
                  </button>
                )
              )}
            </>
          ))
        }
      >
        {open && (
          <>
            <p className="sr-only" role="status">
              {drawerStatus}
            </p>
            <InvoiceSummary row={open} focusRef={summaryRef} />
            {actionError && (
              <DrawerAlert onDismiss={() => setActionError(null)}>{actionError}</DrawerAlert>
            )}
            {paymentError && (
              <DrawerAlert onDismiss={() => setPaymentError(null)}>{paymentError}</DrawerAlert>
            )}
            {emailError && (
              <DrawerAlert onDismiss={() => setEmailError(null)}>{emailError}</DrawerAlert>
            )}
            {blockedPayLink && (
              <div className="il-blocked">
                <span id="blocked-pay-link-note">Your browser blocked the new tab.</span>
                <a
                  ref={blockedPayLinkRef}
                  aria-describedby="blocked-pay-link-note"
                  href={blockedPayLink.preview}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="il-link"
                >
                  Open the pay page for {blockedPayLink.number}
                </a>
                <button
                  type="button"
                  className="rd-btn rd-btn-secondary cw-btn"
                  onClick={() =>
                    void copy(
                      blockedPayLink.href,
                      "Copied the pay link.",
                      "Couldn't copy to the clipboard. Select the link instead.",
                    )
                  }
                >
                  <LuCopy aria-hidden="true" /> Copy link
                </button>
                <button
                  type="button"
                  className="cw-alert-x"
                  aria-label="Dismiss pay link"
                  onClick={() => {
                    setBlockedPayLink(null);
                    focusAfter(viewPayBtn);
                  }}
                >
                  <LuX aria-hidden="true" />
                </button>
              </div>
            )}
            {open.kind === "oneoff" && payCheck && (
              <MarkPaidForm
                id={markPaidFormId}
                row={open}
                check={payCheck}
                theme={theme}
                saving={busy}
                onSubmit={(method) => void markPaid(open.invoice, payCheck, method)}
                onCancel={cancelMarkPaid}
              />
            )}
            <InvoiceBody row={open} />
            {open.kind === "oneoff" && (
              <AccessSection
                email={open.clientEmail}
                busy={busy}
                onReset={() => void handleResetAccess(open.invoice)}
              />
            )}
          </>
        )}
      </DetailDrawer>
    </div>
  );
}
