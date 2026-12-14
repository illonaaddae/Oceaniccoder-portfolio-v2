import type { Booking } from "@/services/api/bookings";
import { MEETING_TYPES } from "@/redesign/data";

/** Bookings (BookingsTab.tsx): filters, search, the call's time and sorting. */

export type BookingStatus = "pending" | "confirmed" | "cancelled";
export type BookingFilter = "all" | "upcoming" | BookingStatus;
export type SortKey = "who" | "call" | "status" | "booked";

export const FILTERS: BookingFilter[] = ["all", "upcoming", "pending", "confirmed", "cancelled"];
export const FILTER_LABELS: Record<BookingFilter, string> = {
  all: "All",
  upcoming: "Upcoming",
  pending: "Pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

export const statusOf = (b: Booking): BookingStatus =>
  b.status === "confirmed" || b.status === "cancelled" ? b.status : "pending";

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};
/** Cancelled takes the plain grey dot. */
export const STATUS_TONE: Record<BookingStatus, "warn" | "ok" | undefined> = {
  pending: "warn",
  confirmed: "ok",
  cancelled: undefined,
};
const STATUS_ORDER: BookingStatus[] = ["pending", "confirmed", "cancelled"];

/** The booking page's own name for the call, and how long it is. */
export function meetingOf(b: Booking): { label: string; duration?: string } {
  const t = MEETING_TYPES.find((m) => m.id === b.meetingType);
  return t ? { label: t.label, duration: t.duration } : { label: b.meetingType || "Call" };
}

/** "09:30 AM" → minutes after midnight; NaN when it doesn't read. */
export function minutesOf(time: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec((time ?? "").trim());
  if (!m) return NaN;
  let h = Number(m[1]) % 12;
  if (!m[3]) h = Number(m[1]);
  else if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2]);
}

/** The call's start as a sortable number: the date, then the time. */
function callKey(b: Booking): number {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.preferredDate ?? "")
    ? Date.UTC(
        Number(b.preferredDate.slice(0, 4)),
        Number(b.preferredDate.slice(5, 7)) - 1,
        Number(b.preferredDate.slice(8, 10)),
      )
    : 0;
  const mins = minutesOf(b.preferredTime);
  return day + (Number.isNaN(mins) ? 0 : mins * 60_000);
}

/** Today's date, "YYYY-MM-DD", on the admin's own calendar. */
export function todayKey(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Not cancelled, and today or later. */
export const isUpcoming = (b: Booking, today = todayKey()) =>
  statusOf(b) !== "cancelled" && (b.preferredDate ?? "") >= today;

export function inFilter(b: Booking, f: BookingFilter, today = todayKey()): boolean {
  if (f === "all") return true;
  if (f === "upcoming") return isUpcoming(b, today);
  return statusOf(b) === f;
}

export function matchesSearch(b: Booking, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [b.name, b.email, b.phone, b.message, meetingOf(b).label].some((v) =>
    v?.toLowerCase().includes(q),
  );
}

const booked = (b: Booking) => (b.$createdAt ? new Date(b.$createdAt).getTime() || 0 : 0);

export function compareBookings(a: Booking, b: Booking, key: SortKey): number {
  if (key === "who") return (a.name ?? "").localeCompare(b.name ?? "");
  if (key === "status")
    return STATUS_ORDER.indexOf(statusOf(a)) - STATUS_ORDER.indexOf(statusOf(b));
  if (key === "call") return callKey(a) - callKey(b);
  return booked(a) - booked(b);
}

/** "Mon 15 Dec" (with the year when it isn't this one). */
export function callDay(date: string | undefined, now = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return date ?? "";
  const [y, m, d] = date!.split("-").map(Number);
  // Noon UTC, read in UTC: the calendar day she was given, whatever the zone.
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const part = (o: Intl.DateTimeFormatOptions) =>
    at.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  const text = `${part({ weekday: "short" })} ${d} ${part({ month: "short" })}`;
  return y === now.getFullYear() ? text : `${text} ${y}`;
}

/** The soonest call still to come, if any. */
export function nextCall(list: Booking[], today = todayKey()): Booking | undefined {
  return list
    .filter((b) => isUpcoming(b, today) && statusOf(b) === "confirmed")
    .sort((a, b) => compareBookings(a, b, "call"))[0];
}
