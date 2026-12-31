import { describe, it, expect } from "vitest";
import type { Bill, FinanceData, Fund, FundGroup, Profile, Txn } from "@/types/finance";
import { planSpending, plannedLiving, plannedWealth, planStreak } from "./planSpending";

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

describe("planSpending", () => {
  it("measures bills by their categories, transport by its own, and upkeep as everything else", () => {
    const d = data({
      txns: [
        txn("expense", "2026-11-03", 27000, { category: "Internet" }),
        txn("expense", "2026-11-04", 4500, { category: "transport" }),
        txn("expense", "2026-11-05", 31250, { category: "Food & groceries" }),
        txn("expense", "2026-11-06", 8000, { category: "Eating out" }),
        txn("fund_spend", "2026-11-06", 99999, { category: "Rent", fundId: "short" }),
        txn("expense", "2026-10-06", 5000, { category: "Eating out" }),
      ],
    });
    const s = planSpending(d, profile, "2026-11", "2026-11-20")!;
    expect(s.bills.map((b) => [b.label, b.category, b.plannedMinor, b.spentMinor])).toEqual([
      ["Internet", "Internet", 27000, 27000],
      ["Water", "Utilities", 5000, 0],
    ]);
    expect(s.transport).toMatchObject({
      category: "Transport",
      plannedMinor: 40000,
      spentMinor: 4500,
    });
    expect(s.upkeep.plannedMinor).toBe(120000);
    expect(s.upkeep.spentMinor).toBe(39250);
    expect(s.upkeep.categories).toEqual([
      { category: "Food & groceries", spentMinor: 31250 },
      { category: "Eating out", spentMinor: 8000 },
    ]);
    expect(s.plannedMinor).toBe(27000 + 5000 + 40000 + 120000);
    expect(s.spentMinor).toBe(27000 + 4500 + 39250);
  });

  it("is null without a plan", () => {
    expect(planSpending(data({ profile: null }), null, "2026-11", "2026-11-20")).toBeNull();
  });

  it("follows the month's own changes to the split", () => {
    const d = data({
      plans: [
        {
          ...stamp,
          id: "plan-2026-11",
          kind: "plan",
          month: "2026-11",
          overrides: { upkeepMinor: 90000 },
        },
      ],
    });
    expect(plannedLiving(d, profile, "2026-11", "2026-11-20")).toBe(32000 + 40000 + 90000);
    expect(plannedLiving(d, profile, "2026-12", "2026-11-20")).toBe(32000 + 40000 + 120000);
  });
});

describe("plannedWealth and planStreak", () => {
  it("plans what the split leaves for the wealth pots", () => {
    // 600,000 − bills 32,000 − transport 40,000 − upkeep 120,000 = 408,000 to invest.
    expect(plannedWealth(data(), profile, "2026-11", "2026-11-20")).toBe(408000);
  });

  it("counts months back in which saving into wealth met the plan", () => {
    const d = data({
      txns: [
        txn("deposit", "2026-09-26", 408000, { fundId: "short" }),
        txn("deposit", "2026-10-26", 300000, { fundId: "short" }),
        txn("deposit", "2026-10-27", 108000, { fundId: "long" }),
        txn("deposit", "2026-11-26", 100, { fundId: "long" }),
      ],
    });
    // November isn't met yet, so it doesn't break the streak; Oct and Sep are.
    expect(planStreak(d, profile, "2026-11", "2026-11-20")).toBe(2);
  });
});
