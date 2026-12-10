import { describe, it, expect } from "vitest";
import type { Fund, Txn, TxnType } from "@/types/finance";
import { progressSeries, progressTotals, savedAtMonthEnd } from "./progress";

let seq = 0;
const stamp = { scope: "me" as const, createdAt: "", updatedAt: "" };

function fund(id: string, group: Fund["group"]): Fund {
  return {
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
  };
}

function txn(type: TxnType, date: string, amountMinor: number, extra: Partial<Txn> = {}): Txn {
  seq += 1;
  return {
    ...stamp,
    id: `t${seq}`,
    kind: "txn",
    type,
    date,
    amountMinor,
    fundId: "",
    toFundId: "",
    category: "",
    note: "",
    ...extra,
  };
}

const funds = [fund("w", "wealth"), fund("r", "rent"), fund("e", "emergency")];

describe("savedAtMonthEnd", () => {
  it("adds every fund's balance up to the last day of the month", () => {
    const txns = [
      txn("opening", "2026-09-01", 50_000, { fundId: "w" }),
      txn("deposit", "2026-10-31", 20_000, { fundId: "r" }),
      txn("deposit", "2026-11-01", 99_000, { fundId: "w" }),
    ];
    expect(savedAtMonthEnd(txns, "2026-10")).toBe(70_000);
  });

  it("takes out withdrawals and fund spending but not transfers between funds", () => {
    const txns = [
      txn("opening", "2026-10-01", 100_000, { fundId: "w" }),
      txn("withdrawal", "2026-10-05", 10_000, { fundId: "w" }),
      txn("fund_spend", "2026-10-06", 30_000, { fundId: "r" }),
      txn("transfer", "2026-10-07", 40_000, { fundId: "w", toFundId: "e" }),
    ];
    expect(savedAtMonthEnd(txns, "2026-10")).toBe(60_000);
  });

  it("ignores income and expenses, which are cash", () => {
    const txns = [txn("income", "2026-10-01", 500_000), txn("expense", "2026-10-02", 1_000)];
    expect(savedAtMonthEnd(txns, "2026-10")).toBe(0);
  });
});

describe("progressSeries", () => {
  it("returns nothing when there are no transactions", () => {
    expect(progressSeries([], funds, "2026-12", 12)).toEqual([]);
  });

  it("starts at the first recorded month when records are younger than the window", () => {
    const txns = [txn("opening", "2026-10-15", 10_000, { fundId: "w" })];
    expect(progressSeries(txns, funds, "2026-12", 12).map((p) => p.month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });

  it("keeps only the last `count` months, oldest first", () => {
    const txns = [txn("opening", "2025-01-01", 10_000, { fundId: "w" })];
    const months = progressSeries(txns, funds, "2026-12", 12).map((p) => p.month);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2026-01");
    expect(months[11]).toBe("2026-12");
  });

  it("carries the month-end total and the Overview's savings rate", () => {
    const txns = [
      txn("opening", "2026-10-01", 100_000, { fundId: "w" }),
      txn("income", "2026-11-25", 400_000),
      txn("deposit", "2026-11-26", 100_000, { fundId: "w" }),
      txn("deposit", "2026-11-26", 90_000, { fundId: "r" }),
    ];
    const [oct, nov] = progressSeries(txns, funds, "2026-11", 12);
    expect(oct).toEqual({
      month: "2026-10",
      savedMinor: 100_000,
      incomeMinor: 0,
      savedToWealthMinor: 0,
      rate: null,
    });
    expect(nov).toEqual({
      month: "2026-11",
      savedMinor: 290_000,
      incomeMinor: 400_000,
      savedToWealthMinor: 100_000,
      rate: 0.25,
    });
  });

  it("ignores records dated after the end month", () => {
    const txns = [
      txn("opening", "2026-10-01", 10_000, { fundId: "w" }),
      txn("deposit", "2027-01-02", 10_000, { fundId: "w" }),
    ];
    const series = progressSeries(txns, funds, "2026-12", 12);
    expect(series[series.length - 1]).toMatchObject({ month: "2026-12", savedMinor: 10_000 });
  });
});

describe("progressTotals", () => {
  it("gives the latest total, the change since the first month and the average rate", () => {
    const series = [
      { month: "2026-10", savedMinor: 100_000, incomeMinor: 0, savedToWealthMinor: 0, rate: null },
      {
        month: "2026-11",
        savedMinor: 150_000,
        incomeMinor: 400_000,
        savedToWealthMinor: 40_000,
        rate: 0.1,
      },
      {
        month: "2026-12",
        savedMinor: 250_000,
        incomeMinor: 400_000,
        savedToWealthMinor: 120_000,
        rate: 0.3,
      },
    ];
    expect(progressTotals(series)).toEqual({
      savedMinor: 250_000,
      changeMinor: 150_000,
      averageRate: 0.2,
    });
  });

  it("weights the average by income, so a small month can't swing it", () => {
    const series = [
      {
        month: "2026-11",
        savedMinor: 0,
        incomeMinor: 100_000,
        savedToWealthMinor: 100_000,
        rate: 1,
      },
      {
        month: "2026-12",
        savedMinor: 0,
        incomeMinor: 900_000,
        savedToWealthMinor: 0,
        rate: 0,
      },
    ];
    expect(progressTotals(series).averageRate).toBe(0.1);
  });

  it("has no average without income and nothing at all without months", () => {
    expect(
      progressTotals([
        { month: "2026-12", savedMinor: 5, incomeMinor: 0, savedToWealthMinor: 0, rate: null },
      ]).averageRate,
    ).toBeNull();
    expect(progressTotals([])).toEqual({ savedMinor: 0, changeMinor: 0, averageRate: null });
  });
});
