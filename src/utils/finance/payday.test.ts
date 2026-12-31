import { describe, it, expect } from "vitest";
import type { Fund, FundGroup, Profile, Txn } from "@/types/finance";
import type { PaydayPlan, PlanLine } from "./plan";
import { fitPots, paydayMonth, paydayRecord, paydaySplit } from "./payday";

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
    fund("rent", "rent", { targetMinor: 1200000 }),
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
      ["rent", "Rent", 180000, 720000, 1200000],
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
  it("on a monthly plan, sends a changed line's pots to their own funds too", () => {
    const split = paydaySplit(
      plan([
        {
          ...line("savings", 40000, "", "Savings"),
          overridden: true,
          pots: [
            { potId: "a", name: "A", amountMinor: 25000, fundId: "emergency" },
            { potId: "b", name: "B", amountMinor: 15000, fundId: "long" },
          ],
        },
        // Investing with no pots keeps its line's fund.
        { ...line("shortTerm", 10000, "short", "Investing"), pots: [] },
      ]),
      funds,
      txns,
    );
    expect(split.pots.map((p) => [p.fundId, p.amountMinor])).toEqual([
      ["emergency", 25000],
      ["long", 15000],
      ["short", 10000],
    ]);
    expect(split.kept).toEqual([]);
  });

  it("on a monthly plan, sends each pot to its own fund and keeps pots with none as cash", () => {
    const split = paydaySplit(
      plan([
        {
          ...line("setAside", 50000, "", "Set aside"),
          parts: [{ fundId: "laptop", label: "Laptop", amountMinor: 30000, wantedMinor: 30000 }],
          pots: [
            { potId: "laptop", name: "Laptop", amountMinor: 30000, fundId: "laptop" },
            { potId: "gas", name: "Gas", amountMinor: 20000, fundId: "" },
          ],
        },
        {
          ...line("shortTerm", 70000, "", "Investing"),
          pots: [
            { potId: "tbills", name: "T-bills", amountMinor: 40000, fundId: "short" },
            { potId: "shares", name: "Shares", amountMinor: 30000, fundId: "long" },
          ],
        },
      ]),
      funds,
      txns,
    );
    expect(split.pots.map((p) => [p.fundId, p.amountMinor])).toEqual([
      ["laptop", 30000],
      ["short", 40000],
      ["long", 30000],
    ]);
    expect(split.kept.map((k) => [k.key, k.label, k.amountMinor])).toEqual([
      ["setAside", "Set aside", 20000],
    ]);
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

describe("paydayMonth", () => {
  const profile = { payday: 25 } as Profile;
  const salary = (id: string, date: string, category = "Salary"): Txn => ({
    ...txn(id, "income", 650000),
    date,
    category,
  });

  it("shows this month's payday until it comes", () => {
    expect(paydayMonth(profile, [], "2026-12-14")).toBe("2026-12");
    expect(paydayMonth(profile, [], "2026-12-25")).toBe("2026-12");
  });

  it("keeps a passed payday that isn't recorded for 10 days, then moves on", () => {
    expect(paydayMonth(profile, [], "2026-12-28")).toBe("2026-12");
    expect(paydayMonth(profile, [], "2027-01-04")).toBe("2026-12");
    expect(paydayMonth(profile, [], "2027-01-05")).toBe("2027-01");
  });

  it("moves on once the payday is recorded, after two days for Undo", () => {
    const rec = [txn("payday-2026-12", "income", 1)];
    expect(paydayMonth(profile, rec, "2026-12-27")).toBe("2026-12");
    expect(paydayMonth(profile, rec, "2026-12-28")).toBe("2027-01");
  });

  it("keeps a payday recorded late on screen for two days from the recording", () => {
    const rec = [{ ...txn("payday-2026-12", "income", 1), createdAt: "2026-12-31T09:00:00.000Z" }];
    expect(paydayMonth(profile, rec, "2026-12-31")).toBe("2026-12");
    expect(paydayMonth(profile, rec, "2027-01-02")).toBe("2026-12");
    expect(paydayMonth(profile, rec, "2027-01-03")).toBe("2027-01");
  });

  it("counts a salary recorded by hand around the payday as recorded", () => {
    expect(paydayMonth(profile, [salary("s", "2026-12-24")], "2026-12-26")).toBe("2027-01");
    expect(paydayMonth(profile, [salary("s", "2026-12-24", "Bonus")], "2026-12-26")).toBe(
      "2026-12",
    );
  });

  it("uses the last day of a short month", () => {
    const late = { payday: 31 } as Profile;
    expect(paydayMonth(late, [], "2027-02-27")).toBe("2027-02");
    expect(paydayMonth(late, [], "2027-03-02")).toBe("2027-02");
  });
});

describe("fitPots", () => {
  const pot = (fundId: string, amountMinor: number) => ({
    fundId,
    label: fundId,
    amountMinor,
    beforeMinor: 0,
    goalMinor: 0,
  });

  it("fills pots in the plan's order up to the salary, so the first default always fits", () => {
    expect(
      fitPots([pot("rent", 600000), pot("em", 10000)], 400000).map((p) => p.amountMinor),
    ).toEqual([400000, 0]);
    expect(
      fitPots([pot("rent", 100000), pot("em", 10000)], 400000).map((p) => p.amountMinor),
    ).toEqual([100000, 10000]);
  });
});
