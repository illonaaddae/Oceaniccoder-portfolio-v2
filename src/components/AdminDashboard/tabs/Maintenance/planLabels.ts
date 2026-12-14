import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { AdminPlan, PlanRow } from "@/services/api/maintenanceAdmin";
import type { PillTone } from "../shared/StatusPill";

/** "19 Jan 2027" for a "2027-01-19" day. */
export const day = (iso: string | null | undefined) =>
  formatDate(iso ? `${iso.slice(0, 10)}T12:00:00Z` : null);

export const price = (p: AdminPlan) => `${formatMinor(p.amountMinor, p.currency)} a ${p.period}`;

export const payingBy = (p: AdminPlan) =>
  p.method === "invoice"
    ? "Invoice"
    : p.card
      ? `Card ending ${p.card.last4}`
      : "Card (none saved yet)";

/** The redesign's status chip tone for each pill tone. */
export const TONE: Record<PillTone, "ok" | "warn" | "danger" | undefined> = {
  success: "ok",
  pending: "warn",
  failed: "danger",
  neutral: undefined,
  "neutral-dashed": undefined,
};

/** The status pill: what the owner needs to notice first. */
export function statusOf(row: PlanRow): { tone: PillTone; label: string } {
  const p = row.plan;
  if (p.status === "overdue") return { tone: "failed", label: "Overdue" };
  if (p.status === "stopped") return { tone: "neutral-dashed", label: "Stopped" };
  if (p.status === "cancelled") return { tone: "neutral", label: "Cancelled" };
  if (p.cancelAt) return { tone: "neutral", label: "Cancelling" };
  if (p.status === "scheduled")
    return p.dunning
      ? { tone: "pending", label: "First payment due" }
      : { tone: "pending", label: "Scheduled" };
  return { tone: "success", label: "Active" };
}

/** The line under the plan: what happens next. */
export function nextLine(row: PlanRow): string {
  const p = row.plan;
  if (p.status === "overdue") return `Unpaid. Stops on ${day(row.stopsOn)} if not paid.`;
  if (p.status === "stopped") return `Stopped on ${day(p.stoppedAt)}, unpaid for a week.`;
  if (p.status === "cancelled") return `Ended on ${day(p.cancelledAt)}.`;
  if (p.cancelAt) return `Cancelled. Ends on ${day(p.cancelAt)}.`;
  if (p.status === "scheduled" && p.dunning)
    return `First payment asked for. Stops on ${day(row.stopsOn)} if not paid.`;
  if (p.status === "scheduled") return `Starts on ${day(p.startsOn)}.`;
  return `Next payment ${day(row.nextOn)}.`;
}
