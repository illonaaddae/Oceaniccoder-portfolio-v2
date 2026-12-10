// Bills and utilities this month: what each active bill needs, what has been
// paid toward it (expenses in its category this month), and what is left.
import type { Bill, Txn } from "@/types/finance";
import { monthOf } from "./ledger";

export type BillState =
  /** Fixed: paid in full this month. */
  | "paid"
  /** Fixed: not yet paid, due today or later. */
  | "due"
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
  state: BillState;
}

export interface BillsMonth {
  rows: BillRow[];
  totalMinor: number;
  /** Paid toward the bills, no more than each one needs. */
  paidMinor: number;
  leftMinor: number;
}

const norm = (category: string) => category.trim().toLowerCase();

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
          state: paidMinor > bill.amountMinor ? "over" : "within",
        };
      const due = dueOn(month, bill.dueDay);
      return {
        bill,
        paidMinor,
        leftMinor,
        dueOn: due,
        state: leftMinor === 0 ? "paid" : due < today ? "overdue" : "due",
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
