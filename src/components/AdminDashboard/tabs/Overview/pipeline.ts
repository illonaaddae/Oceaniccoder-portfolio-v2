// Pure counts and sums for the Overview. Money reuses the Invoices and
// Payments tabs' own helpers, so the three screens always agree.
import type { Invoice } from "@/types";
import type { Payment } from "@/services/api/payments";
import type { QuoteSummary } from "@/types/quote";
import type { Booking } from "@/services/api/bookings";
import type { TabType } from "../../types";
import { computeInvoiceKpis, quoteRows, toInvoiceRows } from "../Invoices/invoiceView";
import type { InvoiceKpis } from "../Invoices/invoiceView";
import { computeKpis, receivedAt, toRows } from "../Payments/paymentView";
import { formatMoney, type CurrencyTotals } from "../shared/money";

// The business runs on Accra time (GMT, no daylight saving).
const ACCRA = "Africa/Accra";
const accraDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACCRA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const accraHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCRA,
  hour: "2-digit",
  hourCycle: "h23",
});

/** "YYYY-MM-DD" in Accra, for a plain date or a timestamp; null if unreadable. */
function dayOf(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : accraDay.format(at);
}

/** Whole days from one "YYYY-MM-DD" to another. */
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function greeting(now: Date): string {
  const h = Number(accraHour.format(now));
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** Quotes sent and not yet accepted or declined. */
export const quotesWaiting = (quotes: QuoteSummary[]) =>
  quotes.filter((q) => q.status === "sent").length;

/** Outstanding and overdue, over one-off and quote stage invoices. */
export function invoiceSummary(
  invoices: Invoice[],
  quotes: QuoteSummary[],
  now: Date,
): InvoiceKpis {
  return computeInvoiceKpis(toInvoiceRows(invoices, quoteRows(quotes), now));
}

/** Money received this calendar month, as the Payments tab counts it. */
export function paidThisMonth(payments: Payment[], now: Date): CurrencyTotals {
  return computeKpis(toRows(payments, now.getTime()), now).thisMonth;
}

export interface MonthPaid {
  /** "YYYY-MM" in Accra. */
  month: string;
  amount: number;
}

export interface PaidTrend {
  currency: string;
  months: MonthPaid[];
}

/**
 * Money received in each of the last `count` calendar months, oldest first,
 * for the currency paid most often. Counted the way the Payments tab counts
 * (paid, not archived). Null when nothing was ever paid.
 */
export function paidByMonth(payments: Payment[], now: Date, count = 6): PaidTrend | null {
  const paid = toRows(payments, now.getTime())
    .filter((r) => !r.archived && r.status === "paid")
    .map((r) => r.payment);
  if (paid.length === 0) return null;
  const uses = new Map<string, number>();
  for (const p of paid) uses.set(p.currency, (uses.get(p.currency) ?? 0) + 1);
  const currency = [...uses.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0][0];

  const [y, m] = accraDay.format(now).split("-").map(Number);
  const months: MonthPaid[] = Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return { month: d.toISOString().slice(0, 7), amount: 0 };
  });
  const byMonth = new Map(months.map((x) => [x.month, x]));
  for (const p of paid) {
    if (p.currency !== currency) continue;
    const slot = byMonth.get(dayOf(receivedAt(p))?.slice(0, 7) ?? "");
    if (slot) slot.amount += p.amount;
  }
  return { currency, months };
}

/** Bookings from today on, not cancelled, soonest first. */
export function upcomingBookings(bookings: Booking[], now: Date, limit = 4): Booking[] {
  const today = accraDay.format(now);
  return bookings
    .filter(
      (b) =>
        b.status !== "cancelled" &&
        /^\d{4}-\d{2}-\d{2}$/.test(b.preferredDate) &&
        b.preferredDate >= today,
    )
    .sort((a, b) =>
      `${a.preferredDate} ${a.preferredTime}`.localeCompare(
        `${b.preferredDate} ${b.preferredTime}`,
      ),
    )
    .slice(0, limit);
}

export interface ExpiringQuote {
  id: string;
  quoteNumber: string;
  clientName: string;
  /** 0 today, 1 tomorrow, up to 3. */
  inDays: number;
}

/** Sent quotes whose offer ends within three days, soonest first. */
export function expiringQuotes(quotes: QuoteSummary[], now: Date): ExpiringQuote[] {
  const today = accraDay.format(now);
  return quotes
    .flatMap((q) => {
      const end = q.status === "sent" ? dayOf(q.validUntil) : null;
      if (!end) return [];
      const inDays = daysBetween(today, end);
      return inDays >= 0 && inDays <= 3
        ? [{ id: q.id, quoteNumber: q.quoteNumber, clientName: q.clientName, inDays }]
        : [];
    })
    .sort((a, b) => a.inDays - b.inDays);
}

export type NeedTone = "danger" | "warn" | "info";

export interface NeedItem {
  id: string;
  tone: NeedTone;
  tab: TabType;
  text: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const money = (totals: CurrencyTotals) =>
  totals.map((t) => formatMoney(t.amount, t.currency)).join(" and ");
const when = (d: number) => (d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`);

/**
 * What needs her, most urgent first: overdue money, then anything with a
 * deadline, then new things to read.
 */
export function needsYou(input: {
  waiting: Partial<Record<TabType, number>>;
  overdueCount: number;
  overdue: CurrencyTotals;
  expiring: ExpiringQuote[];
}): NeedItem[] {
  const { waiting, overdueCount, overdue, expiring } = input;
  const items: NeedItem[] = [];
  if (overdueCount > 0) {
    items.push({
      id: "overdue",
      tone: "danger",
      tab: "invoices",
      text: `${plural(overdueCount, "invoice", "invoices")} overdue, ${money(overdue)}`,
    });
  }
  for (const q of expiring) {
    items.push({
      id: `expiring-${q.id}`,
      tone: "warn",
      tab: "quotes",
      text: `${q.quoteNumber} for ${q.clientName} expires ${when(q.inDays)}`,
    });
  }
  const add = (tab: TabType, tone: NeedTone, one: string, many: string) => {
    const n = waiting[tab] ?? 0;
    if (n > 0) items.push({ id: tab, tone, tab, text: plural(n, one, many) });
  };
  add("bookings", "warn", "booking to confirm", "bookings to confirm");
  add("client-work", "info", "new brief", "new briefs");
  add("messages", "info", "new message", "new messages");
  add("comments", "info", "comment to approve", "comments to approve");
  return items;
}
