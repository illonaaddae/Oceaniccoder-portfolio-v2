import { describe, it, expect } from "vitest";
import type { Bill, Txn } from "@/types/finance";
import { billsThisMonth as clientBillsThisMonth } from "./bills";
import serverBills from "../../../api/shared/finance/bills.js";

// The daily bill reminders work the month out on the server with a copy of
// this. Every month in these tests is worked out both ways and must match.
const billsThisMonth: typeof clientBillsThisMonth = (...args) => {
  const month = clientBillsThisMonth(...args);
  expect(serverBills.billsThisMonth(...args)).toEqual(month);
  return month;
};

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const bill = (name: string, fields: Partial<Bill> = {}): Bill => ({
  ...stamp,
  id: name,
  kind: "bill",
  name,
  type: "fixed",
  amountMinor: 20000,
  dueDay: 10,
  category: name,
  archived: false,
  ...fields,
});
let n = 0;
const spent = (
  category: string,
  date: string,
  amountMinor: number,
  type: Txn["type"] = "expense",
): Txn => ({
  ...stamp,
  id: `t${n++}`,
  kind: "txn",
  type,
  date,
  amountMinor,
  fundId: "",
  toFundId: "",
  category,
  note: "",
});

describe("billsThisMonth", () => {
  const bills = [
    bill("Water", { dueDay: 20, amountMinor: 8000 }),
    bill("Internet", { dueDay: 5, amountMinor: 25000 }),
    bill("ECG", { type: "prepaid", dueDay: 0, amountMinor: 30000, category: "Power" }),
    bill("Data", { type: "prepaid", dueDay: 0, amountMinor: 10000 }),
    bill("Old gym", { archived: true }),
  ];
  const txns = [
    spent("internet", "2026-12-04", 25000),
    spent("Power", "2026-12-02", 20000),
    spent("Power", "2026-12-08", 15000),
    // Last month's and other kinds of money don't count.
    spent("Water", "2026-11-20", 8000),
    spent("Water", "2026-12-01", 8000, "income"),
    spent("Data", "2026-12-03", 4000),
  ];

  it("says which fixed bills are paid, due or overdue, soonest first, then prepaid", () => {
    const { rows } = billsThisMonth(bills, txns, "2026-12", "2026-12-21");
    expect(rows.map((r) => [r.bill.name, r.state, r.paidMinor, r.leftMinor, r.dueOn])).toEqual([
      ["Internet", "paid", 25000, 0, "2026-12-05"],
      ["Water", "overdue", 0, 8000, "2026-12-20"],
      ["Data", "within", 4000, 6000, null],
      ["ECG", "over", 35000, 0, null],
    ]);
    expect(billsThisMonth(bills, txns, "2026-12", "2026-12-16").rows[1].state).toBe("due");
  });

  it("says a fixed bill is due soon from 3 days before its day until the day itself", () => {
    const water = (today: string) =>
      billsThisMonth(bills, txns, "2026-12", today).rows.find((r) => r.bill.name === "Water")!;
    expect([water("2026-12-16").state, water("2026-12-16").daysLeft]).toEqual(["due", 4]);
    expect([water("2026-12-17").state, water("2026-12-17").daysLeft]).toEqual(["soon", 3]);
    expect([water("2026-12-20").state, water("2026-12-20").daysLeft]).toEqual(["soon", 0]);
    expect([water("2026-12-22").state, water("2026-12-22").daysLeft]).toEqual(["overdue", -2]);
    // Paid early, it's just paid; prepaid bills have no day to count to.
    const internet = billsThisMonth(bills, txns, "2026-12", "2026-12-03").rows[0];
    expect([internet.state, internet.daysLeft]).toEqual(["paid", 2]);
    const ecg = billsThisMonth(bills, txns, "2026-12", "2026-12-03").rows.find(
      (r) => r.bill.name === "ECG",
    )!;
    expect(ecg.daysLeft).toBeNull();
  });

  it("totals what the month's bills need, what is paid, and what is left", () => {
    const { totalMinor, paidMinor, leftMinor } = billsThisMonth(
      bills,
      txns,
      "2026-12",
      "2026-12-21",
    );
    // Internet 250 + Water 80 + ECG 300 + Data 100; paid counts no more than each bill.
    expect(totalMinor).toBe(73000);
    expect(paidMinor).toBe(25000 + 30000 + 4000);
    expect(leftMinor).toBe(8000 + 6000);
  });

  it("puts a due day past the month's end on its last day", () => {
    const { rows } = billsThisMonth([bill("Rent", { dueDay: 31 })], [], "2027-02", "2027-02-01");
    expect(rows[0].dueOn).toBe("2027-02-28");
  });
});
