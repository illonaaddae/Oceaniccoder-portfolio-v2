import { describe, it, expect } from "vitest";
import type { ExpectedIncome, FinanceData, Fund, Profile } from "@/types/finance";
import { comingUp } from "./comingUp";

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const rent: Fund = {
  ...stamp,
  id: "rent",
  kind: "fund",
  name: "Rent",
  group: "rent",
  targetMinor: 1200000,
  targetDate: "2027-02-01",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
};

const profile: Profile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-12", amountMinor: 600000 }],
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  startTransportMinor: 40000,
  startUpkeepMinor: 120000,
  transportCategory: "Transport",
  rentFundId: "rent",
  shortTermFundId: "",
  longTermFundId: "",
};

const expected = (fields: Partial<ExpectedIncome>): ExpectedIncome => ({
  ...stamp,
  id: "e1",
  kind: "expected",
  source: "Client balance",
  amountMinor: 200000,
  expectedDate: "2026-12-10",
  note: "",
  depositFundId: "",
  status: "expected",
  receivedTxnIds: [],
  ...fields,
});

const data = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [rent],
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile,
  plans: [],
  version: '"v1"',
  ...fields,
});

describe("comingUp", () => {
  it("lists the payday, money expected and the rent renewal in date order", () => {
    const items = comingUp(data({ expected: [expected({})] }), profile, "2026-12", "2026-12-06");
    expect(items.map((i) => [i.date, i.title, i.sub])).toEqual([
      ["2026-12-10", "Client balance", "expected"],
      ["2026-12-25", "Salary", "Payday"],
      ["2027-02-01", "Rent renews", "GH₵ 12,000.00 still to save"],
    ]);
    expect(items[1]).toMatchObject({ amountMinor: 600000, incoming: true, late: false });
  });

  it("takes the payday amount from the money plan in force", () => {
    const plan = (startsOn: string, salaryMinor: number) => ({
      ...stamp,
      id: `moneyplan-${startsOn}`,
      kind: "moneyplan" as const,
      startsOn,
      salaryMinor,
      pots: [],
      raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
      gigRule: { investPct: 50 },
    });
    const items = comingUp(
      data({
        moneyPlans: [plan("2026-11", 650000), plan("2026-12", 700000), plan("2027-01", 900000)],
      }),
      profile,
      "2026-12",
      "2026-12-06",
    );
    expect(items.find((i) => i.key === "payday")?.amountMinor).toBe(700000);
  });

  it("marks money past its date as late, and leaves out what is too far off or settled", () => {
    const items = comingUp(
      data({
        expected: [
          expected({ id: "late", expectedDate: "2026-12-01" }),
          expected({ id: "far", source: "Far", expectedDate: "2027-03-01" }),
          expected({ id: "gone", source: "Gone", status: "cancelled" }),
        ],
      }),
      profile,
      "2026-12",
      "2026-12-06",
    );
    expect(items.find((i) => i.key === "exp-late")).toMatchObject({ late: true, sub: "late" });
    expect(items.some((i) => i.title === "Far" || i.title === "Gone")).toBe(false);
  });

  it("drops the payday once it is recorded", () => {
    const paid = data({
      txns: [
        {
          ...stamp,
          id: "payday-2026-12",
          kind: "txn",
          type: "income",
          date: "2026-12-25",
          amountMinor: 600000,
          fundId: "",
          toFundId: "",
          category: "Salary",
          note: "",
        },
      ],
    });
    expect(comingUp(paid, profile, "2026-12", "2026-12-06").some((i) => i.key === "payday")).toBe(
      false,
    );
  });

  it("shows the dollars of a USD payment still waiting for its cedis", () => {
    const usd = expected({ currency: "USD", amountMinor: 0, foreignMinor: 50000 });
    const [item] = comingUp(data({ expected: [usd], profile: null }), null, null, "2026-12-06");
    expect(item.usdMinor).toBe(50000);
  });
});
