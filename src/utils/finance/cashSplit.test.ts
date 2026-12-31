import { describe, it, expect } from "vitest";
import type { Bill, FinanceData, Fund, FundGroup, Profile, Txn } from "@/types/finance";
import { cashSplit } from "./cashSplit";

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const fund = (id: string, group: FundGroup, fields: Partial<Fund> = {}): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name: id,
  group,
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
  ...fields,
});

let n = 0;
const txn = (
  type: Txn["type"],
  date: string,
  amountMinor: number,
  fields: Partial<Txn> = {},
): Txn => ({
  ...stamp,
  id: `t${++n}`,
  kind: "txn",
  type,
  date,
  amountMinor,
  fundId: "",
  toFundId: "",
  category: "",
  note: "",
  ...fields,
});

const bill = (name: string, amountMinor: number, category = name): Bill => ({
  ...stamp,
  id: name.toLowerCase(),
  kind: "bill",
  name,
  type: "fixed",
  amountMinor,
  dueDay: 5,
  category,
  archived: false,
});

const profile: Profile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-01", amountMinor: 600000 }],
  payday: 25,
  savingsSharePct: 0,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  startTransportMinor: 40000,
  startUpkeepMinor: 120000,
  transportCategory: "Transport",
  rentFundId: "",
  shortTermFundId: "short",
  longTermFundId: "long",
};

const data = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [fund("short", "wealth"), fund("long", "wealth"), fund("emergency", "emergency")],
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile,
  plans: [],
  bills: [bill("Internet", 27000), bill("Water", 5000, "Utilities")],
  version: null,
  ...fields,
});

const TODAY = "2026-11-20";

describe("cashSplit", () => {
  it("keeps the month's unspent living money, then fills the plan's pots in order", () => {
    // Living planned: bills 32,000 + transport 40,000 + upkeep 120,000 = 192,000.
    const d = data({
      txns: [
        txn("income", "2026-11-01", 300000, { category: "Salary" }),
        txn("expense", "2026-11-05", 50000, { category: "Food & groceries" }),
      ],
    });
    const s = cashSplit(d, profile, d.funds, TODAY);
    expect(s.cashMinor).toBe(250000);
    expect(s.livingPlannedMinor).toBe(192000);
    expect(s.livingSpentMinor).toBe(50000);
    expect(s.keepMinor).toBe(142000);
    // 108,000 left: the short-term pot comes first in the plan and takes it all.
    expect(s.pots.map((p) => [p.fundId, p.amountMinor])).toEqual([
      ["short", 108000],
      ["long", 0],
      ["emergency", 0],
    ]);
  });

  it("keeps all the cash when the month's living needs more than there is", () => {
    const d = data({ txns: [txn("income", "2026-11-01", 100000, { category: "Salary" })] });
    const s = cashSplit(d, profile, d.funds, TODAY);
    expect(s.keepMinor).toBe(100000);
    expect(s.pots.every((p) => p.amountMinor === 0)).toBe(true);
  });

  it("lists each active pot with what it holds, and leaves archived ones out", () => {
    const funds = [fund("short", "wealth"), fund("old", "goal", { archived: true })];
    const d = data({
      funds,
      txns: [
        txn("income", "2026-11-01", 500000, { category: "Salary" }),
        txn("deposit", "2026-11-02", 7000, { fundId: "short" }),
      ],
    });
    const s = cashSplit(d, null, funds, TODAY);
    expect(s.cashMinor).toBe(493000);
    expect(s.keepMinor).toBe(0);
    expect(s.pots).toEqual([
      { fundId: "short", label: "short", beforeMinor: 7000, amountMinor: 0 },
    ]);
  });
});
