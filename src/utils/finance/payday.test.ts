import { describe, it, expect } from "vitest";
import type { Fund, FundGroup, Txn } from "@/types/finance";
import type { PaydayPlan, PlanLine } from "./plan";
import { paydayRecord, paydaySplit } from "./payday";

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const fund = (id: string, group: FundGroup, fields: Partial<Fund> = {}): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name: id[0].toUpperCase() + id.slice(1),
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

const txn = (id: string, type: Txn["type"], amountMinor: number, fundId = ""): Txn => ({
  ...stamp,
  id,
  kind: "txn",
  type,
  date: "2026-11-25",
  amountMinor,
  fundId,
  toFundId: "",
  category: "",
  note: "",
});

const line = (
  key: PlanLine["key"],
  amountMinor: number,
  fundId = "",
  label: string = key,
): PlanLine => ({
  key,
  label,
  amountMinor,
  suggestedMinor: amountMinor,
  overridden: false,
  reducedFromMinor: null,
  fundId,
});

const plan = (lines: PlanLine[]): PaydayPlan => ({
  salaryMinor: 650000,
  lines,
  shortfallMinor: 0,
  rent: null,
  emergency: {
    targetMinor: 900000,
    balanceMinor: 650000,
    monthlyCostsMinor: 300000,
    monthsCovered: 2.1,
  },
  rentLineShortMinor: 0,
  basedOnMonths: 3,
});

describe("paydaySplit", () => {
  const funds = [
    fund("rent", "rent", { targetMinor: 1080000 }),
    fund("emergency", "emergency"),
    fund("laptop", "goal", { targetMinor: 600000 }),
    fund("short", "wealth"),
    fund("long", "wealth"),
    fund("old", "wealth", { archived: true }),
  ];
  const txns = [txn("a", "deposit", 720000, "rent"), txn("b", "deposit", 650000, "emergency")];

  it("puts lines with a fund into pots, with each fund's balance and goal, and keeps the rest as cash", () => {
    const split = paydaySplit(
      plan([
        line("rent", 180000, "rent", "Rent top-up"),
        line("bills", 42000, "", "Bills and utilities"),
        line("transport", 69000),
        line("upkeep", 150000),
        line("savings", 74000, "emergency", "Savings"),
        {
          ...line("setAside", 60000, "", "Set aside"),
          parts: [{ fundId: "laptop", label: "Laptop", amountMinor: 60000, wantedMinor: 60000 }],
        },
        line("shortTerm", 45000, "short", "Short-term"),
        line("longTerm", 30000, "long", "Long-term"),
      ]),
      funds,
      txns,
    );
    expect(
      split.pots.map((p) => [p.fundId, p.label, p.amountMinor, p.beforeMinor, p.goalMinor]),
    ).toEqual([
      ["rent", "Rent", 180000, 720000, 1080000],
      ["emergency", "Emergency", 74000, 650000, 900000],
      ["laptop", "Laptop", 60000, 0, 600000],
      ["short", "Short", 45000, 0, 0],
      ["long", "Long", 30000, 0, 0],
    ]);
    expect(split.kept.map((k) => [k.key, k.amountMinor])).toEqual([
      ["bills", 42000],
      ["transport", 69000],
      ["upkeep", 150000],
    ]);
  });

  it("keeps a line as cash when its fund is missing or archived, and leaves out nothing-lines", () => {
    const split = paydaySplit(
      plan([
        line("savings", 74000, "", "Savings"),
        line("shortTerm", 45000, "old", "Short-term"),
        line("longTerm", 0, "long", "Long-term"),
      ]),
      funds,
      txns,
    );
    expect(split.pots).toEqual([]);
    expect(split.kept.map((k) => [k.label, k.amountMinor])).toEqual([
      ["Savings", 74000],
      ["Short-term", 45000],
    ]);
  });

  it("makes one pot of two lines on the same fund", () => {
    const split = paydaySplit(
      plan([
        line("shortTerm", 45000, "short", "Short-term"),
        line("longTerm", 30000, "short", "Long-term"),
      ]),
      funds,
      txns,
    );
    expect(split.pots.map((p) => [p.fundId, p.amountMinor])).toEqual([["short", 75000]]);
  });
});

describe("paydayRecord", () => {
  it("finds a month's recorded salary and its deposits", () => {
    const txns = [
      txn("payday-2026-11", "income", 650000),
      txn("payday-2026-11-1", "deposit", 180000, "rent"),
      txn("payday-2026-10", "income", 650000),
      txn("payday-2026-110", "income", 1),
    ];
    const rec = paydayRecord(txns, "2026-11");
    expect(rec?.income?.id).toBe("payday-2026-11");
    expect(rec?.deposits.map((t) => t.id)).toEqual(["payday-2026-11-1"]);
    expect(rec?.depositedMinor).toBe(180000);
    expect(paydayRecord(txns, "2026-12")).toBeNull();
  });
});
