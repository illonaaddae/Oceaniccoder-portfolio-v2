// Bills and utilities this month: what each active bill needs, what has been
// paid toward it (expenses in its category this month), and what is left.
import type { Bill, Txn } from "@/types/finance";
import { monthOf } from "./ledger";

export type BillState =
  /** Fixed: paid in full this month. */
  | "paid"
  /** Fixed: not yet paid, due later than the next 3 days. */
  | "due"
  /** Fixed: not yet paid, due today or within the next 3 days. */
  | "soon"
  /** Fixed: its due day has passed unpaid. */
  | "overdue"
  /** Prepaid: within its monthly limit. */
  | "within"
  /** Prepaid: more than its limit spent this month. */
  | "over";

export interface BillRow {
  bill: Bill;
  paidMinor: number;
  /** What the bill still needs this month (0 once paid, or the limit is used). */
  leftMinor: number;
  /** A fixed bill's due date this month; null for prepaid. */
  dueOn: string | null;
  /** Days from today to the due date (negative once past); null for prepaid. */
  daysLeft: number | null;
  state: BillState;
}

export interface BillsMonth {
  rows: BillRow[];
  totalMinor: number;
  /** Paid toward the bills, no more than each one needs. */
  paidMinor: number;
  leftMinor: number;
}

/** A fixed bill is "soon" from this many days before its due date. */
export const SOON_DAYS = 3;

const norm = (category: string) => category.trim().toLowerCase();

const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** "2027-02" and day 31 → "2027-02-28". */
function dueOn(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Fixed bills by due date, then prepaid ones by name. Archived bills are left out. */
export function billsThisMonth(
  bills: Bill[] | undefined,
  txns: Txn[],
  month: string,
  today: string,
): BillsMonth {
  const spent = new Map<string, number>();
  for (const t of txns)
    if (t.type === "expense" && monthOf(t.date) === month)
      spent.set(norm(t.category), (spent.get(norm(t.category)) ?? 0) + t.amountMinor);

  const rows = (bills ?? [])
    .filter((b) => !b.archived)
    .map((bill): BillRow => {
      const paidMinor = spent.get(norm(bill.category)) ?? 0;
      const leftMinor = Math.max(0, bill.amountMinor - paidMinor);
      if (bill.type === "prepaid")
        return {
          bill,
          paidMinor,
          leftMinor,
          dueOn: null,
          daysLeft: null,
          state: paidMinor > bill.amountMinor ? "over" : "within",
        };
      const due = dueOn(month, bill.dueDay);
      const daysLeft = daysFrom(today, due);
      return {
        bill,
        paidMinor,
        leftMinor,
        dueOn: due,
        daysLeft,
        state:
          leftMinor === 0
            ? "paid"
            : daysLeft < 0
              ? "overdue"
              : daysLeft <= SOON_DAYS
                ? "soon"
                : "due",
      };
    })
    .sort((a, b) =>
      a.dueOn && b.dueOn
        ? a.dueOn.localeCompare(b.dueOn) || a.bill.name.localeCompare(b.bill.name)
        : a.dueOn
          ? -1
          : b.dueOn
            ? 1
            : a.bill.name.localeCompare(b.bill.name),
    );

  const totalMinor = rows.reduce((acc, r) => acc + r.bill.amountMinor, 0);
  const paidMinor = rows.reduce((acc, r) => acc + Math.min(r.paidMinor, r.bill.amountMinor), 0);
  return { rows, totalMinor, paidMinor, leftMinor: totalMinor - paidMinor };
}
