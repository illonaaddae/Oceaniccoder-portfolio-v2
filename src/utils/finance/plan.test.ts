import { describe, it, expect } from "vitest";
import type {
  Bill,
  ExpectedIncome,
  FinanceData,
  Fund,
  FundGroup,
  MoneyPlan,
  MoneyPot,
  PlanMonth,
  Profile,
  Txn,
  TxnType,
} from "@/types/finance";
import {
  cedisFor,
  inflatedTarget,
  livingAverages,
  nextPaydayMonth,
  paydayOn,
  paydayPlan as clientPaydayPlan,
  rentStatus as clientRentStatus,
  salaryFor,
  suggestClientSplit,
} from "./plan";
import serverPlan from "../../../api/shared/finance/plan.js";

// The payday brief works the plan out on the server with a copy of this
// maths. Every plan in these tests is worked out both ways and must match.
const paydayPlan: typeof clientPaydayPlan = (...args) => {
  const plan = clientPaydayPlan(...args);
  expect(serverPlan.paydayPlan(...args)).toEqual(plan);
  return plan;
};
const rentStatus: typeof clientRentStatus = (...args) => {
  const status = clientRentStatus(...args);
  expect(serverPlan.rentStatus(...args)).toEqual(status);
  return status;
};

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
const txn = (type: TxnType, date: string, amountMinor: number, fields: Partial<Txn> = {}): Txn => ({
  ...stamp,
  id: `t${n++}`,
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

const expected = (fields: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  ...stamp,
  id: "wa",
  kind: "expected",
  source: "Harbour Tours",
  amountMinor: 750000,
  expectedDate: "2026-12-20",
  note: "",
  depositFundId: "rent",
  status: "expected",
  receivedTxnIds: [],
  ...fields,
});

const profile = (fields: Partial<Profile> = {}): Profile => ({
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
  shortTermFundId: "short",
  longTermFundId: "long",
  ...fields,
});

const data = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [
    fund("rent", "rent", { targetMinor: 1200000, targetDate: "2027-02-01" }),
    fund("emergency", "emergency"),
    fund("short", "wealth"),
    fund("long", "wealth"),
  ],
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [expected()],
  profile: null,
  plans: [],
  version: "v1",
  ...fields,
});

// Leaves rent 2,800.00 short, or 1,400.00 from each of the two paydays left.
const smallTopUp = () => [expected({ amountMinor: 920000 })];

const amounts = (plan: ReturnType<typeof paydayPlan>) =>
  Object.fromEntries(plan.lines.map((l) => [l.key, l.amountMinor]));

describe("salaryFor", () => {
  it("uses the latest entry on or before the month", () => {
    const p = profile({
      salaries: [
        { from: "2026-06", amountMinor: 500000 },
        { from: "2026-12", amountMinor: 600000 },
      ],
    });
    expect(salaryFor(p, "2026-11")).toBe(500000);
    expect(salaryFor(p, "2026-12")).toBe(600000);
    expect(salaryFor(p, "2027-03")).toBe(600000);
    expect(salaryFor(p, "2026-01")).toBe(0);
  });
});

describe("paydays", () => {
  it("paydayOn clamps to the month's last day", () => {
    expect(paydayOn(profile({ payday: 31 }), "2027-02")).toBe("2027-02-28");
    expect(paydayOn(profile({ payday: 5 }), "2027-02")).toBe("2027-02-05");
  });

  it("the next payday is this month's until it has passed", () => {
    expect(nextPaydayMonth(profile(), "2026-12-25")).toBe("2026-12");
    expect(nextPaydayMonth(profile(), "2026-12-26")).toBe("2027-01");
  });
});

describe("livingAverages", () => {
  const spend = (month: string, transport: number, upkeep: number) => [
    txn("expense", `${month}-10`, transport, { category: "Transport" }),
    txn("expense", `${month}-11`, upkeep, { category: "Food" }),
  ];

  it("skips months with no expenses and falls back to the starting figures", () => {
    const txns = [...spend("2026-09", 30000, 100000), ...spend("2026-11", 50000, 140000)];
    expect(livingAverages(txns, profile(), "2026-12")).toEqual({
      transportMinor: 40000,
      upkeepMinor: 120000,
      basedOnMonths: 2,
    });
    expect(livingAverages(spend("2026-11", 50000, 140000), profile(), "2026-12")).toEqual({
      transportMinor: 40000,
      upkeepMinor: 120000,
      basedOnMonths: 1,
    });
  });

  it("uses only the last 3 months with records, before the month planned", () => {
    const txns = [
      ...spend("2026-07", 900000, 900000),
      ...spend("2026-08", 30000, 90000),
      ...spend("2026-09", 30000, 90000),
      ...spend("2026-11", 30000, 90000),
      ...spend("2026-12", 900000, 900000),
    ];
    expect(livingAverages(txns, profile(), "2026-12")).toEqual({
      transportMinor: 30000,
      upkeepMinor: 90000,
      basedOnMonths: 3,
    });
  });

  it("matches the transport category whatever its case, and ignores other transaction types", () => {
    const txns = [
      ...spend("2026-10", 30000, 100000),
      txn("expense", "2026-11-02", 50000, { category: " transport " }),
      txn("expense", "2026-11-03", 140000, { category: "" }),
      txn("fund_spend", "2026-11-04", 1200000, { fundId: "rent" }),
    ];
    expect(livingAverages(txns, profile(), "2026-12")).toMatchObject({
      transportMinor: 40000,
      upkeepMinor: 120000,
    });
  });
});

describe("rentStatus", () => {
  it("the Harbour Tours example", () => {
    expect(rentStatus(data(), profile(), "2026-12-06")).toMatchObject({
      fundId: "rent",
      targetMinor: 1200000,
      renewsOn: "2027-02-01",
      balanceMinor: 0,
      countedExpectedMinor: 750000,
      late: [],
      stillNeededMinor: 450000,
      paydaysLeft: 2,
      perPaydayMinor: 225000,
      perPaydayWithoutLateMinor: 225000,
      atRisk: false,
      needsSetup: false,
    });
  });

  it("counts what the rent fund already holds", () => {
    const d = data({ txns: [txn("deposit", "2026-11-01", 100000, { fundId: "rent" })] });
    expect(rentStatus(d, profile(), "2026-12-06")).toMatchObject({
      balanceMinor: 100000,
      stillNeededMinor: 350000,
      perPaydayMinor: 175000,
    });
  });

  it("a late expected payment still counts but puts rent at risk", () => {
    const status = rentStatus(data(), profile(), "2026-12-21");
    expect(status).toMatchObject({
      countedExpectedMinor: 750000,
      stillNeededMinor: 450000,
      paydaysLeft: 2,
      perPaydayMinor: 225000,
      perPaydayWithoutLateMinor: 600000,
      atRisk: true,
    });
    expect(status?.late.map((e) => e.id)).toEqual(["wa"]);
  });

  it("money paid on the site but not yet confirmed is not late", () => {
    const d = data({ expected: [expected({ sitePaidOn: "2026-12-19" })] });
    const status = rentStatus(d, profile(), "2026-12-21");
    expect(status?.late).toEqual([]);
    expect(status).toMatchObject({
      countedExpectedMinor: 750000,
      perPaydayWithoutLateMinor: 225000,
    });
  });

  it("a stage paid on the site before it was due counts toward rent", () => {
    const d = data({ expected: [expected({ expectedDate: "", sitePaidOn: "2026-12-02" })] });
    expect(rentStatus(d, profile(), "2026-12-06")?.countedExpectedMinor).toBe(750000);
  });

  it("a USD entry with no cedi amount counts nothing", () => {
    const d = data({
      expected: [expected({ currency: "USD", foreignMinor: 50000, amountMinor: 0 })],
    });
    expect(rentStatus(d, profile(), "2026-12-06")?.countedExpectedMinor).toBe(0);
    // Past due, it isn't named as late rent at GH₵ 0.00 either.
    expect(rentStatus(d, profile(), "2026-12-21")?.late).toEqual([]);
  });

  const rate = (day: string, usd: number) => ({
    id: `rate-${day}`,
    day,
    usd,
    gbp: 15,
    eur: 13,
    source: "https://www.exchangerate-api.com",
    fetchedAt: `${day}T08:00:00.000Z`,
  });

  it("a USD entry with no cedi amount counts at the latest day's rate, rounded down", () => {
    const d = data({
      expected: [expected({ currency: "USD", foreignMinor: 50000, amountMinor: 0 })],
      rates: [rate("2026-12-05", 11.5), rate("2026-12-06", 11.9066)],
    });
    expect(rentStatus(d, profile(), "2026-12-06")?.countedExpectedMinor).toBe(595330);
  });

  it("a USD entry with its cedis entered counts the cedis, not the rate", () => {
    const d = data({
      expected: [expected({ currency: "USD", foreignMinor: 50000, amountMinor: 600000 })],
      rates: [rate("2026-12-06", 11.9066)],
    });
    expect(rentStatus(d, profile(), "2026-12-06")?.countedExpectedMinor).toBe(600000);
  });

  it("cedisFor says which rate converted an entry", () => {
    const usdEntry = expected({ currency: "USD", foreignMinor: 12345, amountMinor: 0 });
    expect(cedisFor(usdEntry, [rate("2026-12-06", 11.9066)])).toEqual({
      amountMinor: 146986,
      convertedAt: { rate: 11.9066, day: "2026-12-06" },
    });
    expect(cedisFor(usdEntry, [])).toEqual({ amountMinor: 0 });
    expect(cedisFor(usdEntry, undefined)).toEqual({ amountMinor: 0 });
    expect(cedisFor(expected(), [rate("2026-12-06", 11.9)])).toEqual({ amountMinor: 750000 });
  });

  it("an imported entry pointed at no fund doesn't count beside her own", () => {
    const d = data({
      expected: [
        expected(),
        expected({
          id: "cp-stage-q1-balance",
          depositFundId: "",
          linkKey: "stage:q1:balance",
          expectedDate: "2026-11-29",
        }),
      ],
    });
    expect(rentStatus(d, profile(), "2026-12-06")?.countedExpectedMinor).toBe(750000);
  });

  it("ignores expected money that is undated, due after renewal, received, or for another fund", () => {
    const d = data({
      expected: [
        expected({ id: "a", expectedDate: "" }),
        expected({ id: "b", expectedDate: "2027-03-01" }),
        expected({ id: "c", status: "received" }),
        expected({ id: "d", depositFundId: "emergency" }),
      ],
    });
    expect(rentStatus(d, profile(), "2026-12-06")).toMatchObject({
      countedExpectedMinor: 0,
      stillNeededMinor: 1200000,
      perPaydayMinor: 600000,
    });
  });

  it("rounds the top-up up to a whole cedi", () => {
    const d = data({ expected: [expected({ amountMinor: 750001 })] });
    expect(rentStatus(d, profile(), "2026-12-06")?.perPaydayMinor).toBe(225000);
    const odd = data({ expected: [expected({ amountMinor: 749999 })] });
    expect(rentStatus(odd, profile(), "2026-12-06")?.perPaydayMinor).toBe(225100);
  });

  it("renewal today with money still needed is due now and at risk", () => {
    const status = rentStatus(data(), profile(), "2027-02-01");
    expect(status?.paydaysLeft).toBe(0);
    expect(status?.perPaydayMinor).toBe(status?.stillNeededMinor);
    expect(status?.atRisk).toBe(true);
  });

  it("a renewal date already passed asks for the next one", () => {
    expect(rentStatus(data(), profile(), "2027-02-02")).toMatchObject({
      needsSetup: true,
      perPaydayMinor: 0,
    });
  });

  it("no rent fund, or one with no target date, asks for setup", () => {
    expect(rentStatus(data(), profile({ rentFundId: "" }), "2026-12-06")).toBeNull();
    const undated = data({ funds: [fund("rent", "rent", { targetMinor: 1200000 })] });
    expect(rentStatus(undated, profile(), "2026-12-06")).toMatchObject({ needsSetup: true });
    const plan = paydayPlan(undated, profile(), "2026-12", "2026-12-06");
    expect(plan.lines.map((l) => l.key)).not.toContain("rent");
    expect(plan.lines.every((l) => Number.isFinite(l.amountMinor))).toBe(true);
  });

  it("is at risk when the top-up is more than salary leaves after living costs", () => {
    const d = data({ expected: [] });
    expect(rentStatus(d, profile(), "2026-12-06")).toMatchObject({
      perPaydayMinor: 600000,
      atRisk: true,
    });
  });
});

describe("paydayPlan", () => {
  it("splits in order", () => {
    const plan = paydayPlan(data(), profile(), "2026-12", "2026-12-06");
    expect(plan.lines.map((l) => l.key)).toEqual([
      "rent",
      "transport",
      "upkeep",
      "savings",
      "shortTerm",
      "longTerm",
    ]);
    expect(amounts(plan)).toEqual({
      rent: 225000,
      transport: 40000,
      upkeep: 120000,
      savings: 120000,
      shortTerm: 47500,
      longTerm: 47500,
    });
    expect(plan.salaryMinor).toBe(600000);
    expect(plan.shortfallMinor).toBe(0);
    expect(plan.emergency).toEqual({
      targetMinor: 780000,
      balanceMinor: 0,
      monthlyCostsMinor: 260000,
      monthsCovered: 0,
    });
    expect(plan.lines.find((l) => l.key === "shortTerm")?.fundId).toBe("short");
  });

  it("savings stops at the emergency target and the rest goes to investing", () => {
    const d = data({ txns: [txn("opening", "2026-10-01", 700000, { fundId: "emergency" })] });
    const plan = amounts(paydayPlan(d, profile(), "2026-12", "2026-12-06"));
    expect(plan.savings).toBe(80000);
    expect(plan.shortTerm + plan.longTerm).toBe(135000);
  });

  it("an owner override is kept and later lines share what's left", () => {
    const plans: PlanMonth[] = [
      {
        ...stamp,
        id: "plan-2026-12",
        kind: "plan",
        month: "2026-12",
        overrides: { upkeepMinor: 200000 },
      },
    ];
    const plan = paydayPlan(data({ plans }), profile(), "2026-12", "2026-12-06");
    const upkeep = plan.lines.find((l) => l.key === "upkeep");
    expect(upkeep).toMatchObject({ amountMinor: 200000, suggestedMinor: 120000, overridden: true });
    expect(amounts(plan)).toMatchObject({ savings: 120000, shortTerm: 7500, longTerm: 7500 });
  });

  it("a salary too small shrinks investments, then savings, and shows the shortfall", () => {
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 330000 }] });
    const plan = paydayPlan(data(), p, "2026-12", "2026-12-06");
    expect(amounts(plan)).toEqual({
      rent: 225000,
      transport: 40000,
      upkeep: 65000,
      savings: 0,
      shortTerm: 0,
      longTerm: 0,
    });
    expect(plan.shortfallMinor).toBe(55000);
  });

  it("never cuts rent: rent above the salary shows the gap", () => {
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 100000 }] });
    const plan = paydayPlan(data(), p, "2026-12", "2026-12-06");
    expect(amounts(plan)).toMatchObject({ rent: 225000, transport: 0, upkeep: 0 });
    expect(plan.shortfallMinor).toBe(285000);
  });

  it("reports how many months of records the living costs are based on", () => {
    expect(paydayPlan(data(), profile(), "2026-12", "2026-12-06").basedOnMonths).toBe(0);
  });
});

describe("review fixes", () => {
  it("the figure without late money doesn't count a surplus from the fund", () => {
    const d = data({ txns: [txn("opening", "2026-10-01", 500000, { fundId: "rent" })] });
    const status = rentStatus(d, profile(), "2026-12-21");
    expect(status?.stillNeededMinor).toBe(0);
    expect(status?.perPaydayWithoutLateMinor).toBe(350000);
  });

  it("the averages leave out the month still running", () => {
    const spend = (month: string, amount: number) =>
      txn("expense", `${month}-02`, amount, { category: "Transport" });
    const d = data({
      txns: [spend("2026-10", 40000), spend("2026-11", 40000), spend("2026-12", 1000)],
    });
    const plan = paydayPlan(d, profile({ payday: 1 }), "2027-01", "2026-12-02");
    expect(plan.basedOnMonths).toBe(2);
    expect(plan.lines.find((l) => l.key === "transport")?.amountMinor).toBe(40000);
  });

  it("rent risk is judged on the planned payday's salary", () => {
    const p = profile({
      salaries: [
        { from: "2026-11", amountMinor: 300000 },
        { from: "2027-01", amountMinor: 650000 },
      ],
    });
    const d = data({ expected: [expected({ expectedDate: "2027-01-10" })] });
    expect(rentStatus(d, p, "2026-12-26")).toMatchObject({ perPaydayMinor: 450000, atRisk: false });
  });

  it("shrinks transport after upkeep is gone", () => {
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 235000 }] });
    const plan = paydayPlan(data(), p, "2026-12", "2026-12-06");
    expect(amounts(plan)).toMatchObject({ rent: 225000, transport: 10000, upkeep: 0, savings: 0 });
    expect(plan.shortfallMinor).toBe(150000);
  });

  it("averages the months, rounded to a pesewa", () => {
    const month = (m: string, t: number, u: number) => [
      txn("expense", `${m}-10`, t, { category: "Transport" }),
      txn("expense", `${m}-11`, u, { category: "Food" }),
    ];
    const txns = [
      ...month("2026-09", 10000, 30000),
      ...month("2026-10", 20000, 30000),
      ...month("2026-11", 25001, 30001),
    ];
    expect(livingAverages(txns, profile(), "2026-12")).toEqual({
      transportMinor: 18334,
      upkeepMinor: 30000,
      basedOnMonths: 3,
    });
  });

  it("says when a changed line was cut to fit the salary", () => {
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 335000 }] });
    const plans: PlanMonth[] = [
      {
        ...stamp,
        id: "plan-2026-12",
        kind: "plan",
        month: "2026-12",
        overrides: { upkeepMinor: 200000 },
      },
    ];
    const upkeep = paydayPlan(data({ plans }), p, "2026-12", "2026-12-06").lines.find(
      (l) => l.key === "upkeep",
    );
    expect(upkeep).toMatchObject({
      amountMinor: 70000,
      overridden: true,
      reducedFromMinor: 200000,
    });
  });
});

describe("PR review fixes", () => {
  it("a rent fund that already holds the target is never at risk", () => {
    const full = [txn("opening", "2026-10-01", 1200000, { fundId: "rent" })];
    const poor = profile({ salaries: [{ from: "2026-12", amountMinor: 100000 }] });
    expect(rentStatus(data({ txns: full, expected: [] }), poor, "2026-12-06")?.atRisk).toBe(false);
    expect(rentStatus(data({ txns: full }), profile(), "2026-12-21")?.atRisk).toBe(false);
  });

  it("an archived rent fund counts as no rent fund", () => {
    const d = data({
      funds: [
        fund("rent", "rent", { targetMinor: 1200000, targetDate: "2027-02-01", archived: true }),
      ],
    });
    expect(rentStatus(d, profile(), "2026-12-06")).toBeNull();
  });

  it("a rent line changed below what rent needs puts rent at risk", () => {
    const plans: PlanMonth[] = [
      {
        ...stamp,
        id: "plan-2026-12",
        kind: "plan",
        month: "2026-12",
        overrides: { rentMinor: 100000 },
      },
    ];
    const plan = paydayPlan(data({ plans }), profile(), "2026-12", "2026-12-06");
    expect(plan.rentLineShortMinor).toBe(125000);
    expect(plan.rent?.atRisk).toBe(true);
    expect(paydayPlan(data(), profile(), "2026-12", "2026-12-06").rentLineShortMinor).toBe(0);
  });
});

describe("PR re-review fixes", () => {
  it("asks no rent of a payday that comes after the renewal", () => {
    const plan = paydayPlan(data({ expected: [] }), profile(), "2027-02", "2027-01-26");
    expect(plan.lines.map((l) => l.key)).not.toContain("rent");
    expect(plan.rentLineShortMinor).toBe(0);
    expect(plan.rent).toMatchObject({ paydaysLeft: 0, stillNeededMinor: 1200000, atRisk: true });
  });

  it("on the last payday, a rent line changed below the need warns", () => {
    const d = data({
      expected: [expected({ expectedDate: "2027-01-20", amountMinor: 920000 })],
      plans: [
        {
          ...stamp,
          id: "plan-2027-01",
          kind: "plan",
          month: "2027-01",
          overrides: { rentMinor: 140000 },
        },
      ],
    });
    const plan = paydayPlan(d, profile(), "2027-01", "2027-01-06");
    expect(plan.rent).toMatchObject({ paydaysLeft: 1, perPaydayMinor: 280000, atRisk: true });
    expect(plan.rentLineShortMinor).toBe(140000);
  });
});

describe("suggestClientSplit", () => {
  // Rent still needs 280_000 by its renewal; the emergency target is 780_000.
  const TODAY = "2026-12-06";
  const nearlyFull = data({
    txns: [txn("opening", "2026-10-01", 730000, { fundId: "emergency" })],
    expected: smallTopUp(),
  });
  const needsSome = () => data({ expected: smallTopUp() });
  const byFund = (lines: ReturnType<typeof suggestClientSplit>) =>
    Object.fromEntries(lines.map((l) => [l.fundId, l.amountMinor]));

  it("fills rent first", () => {
    const lines = suggestClientSplit(needsSome(), profile(), 500000, TODAY);
    expect(lines[0]).toEqual({ fundId: "rent", label: "rent", amountMinor: 280000 });
    expect(suggestClientSplit(needsSome(), profile(), 200000, TODAY)).toEqual([
      { fundId: "rent", label: "rent", amountMinor: 200000 },
    ]);
  });

  it("sends the emergency share of the rest, only up to its target", () => {
    const lines = suggestClientSplit(nearlyFull, profile(), 500000, TODAY);
    expect(lines.map((l) => l.fundId)).toEqual(["rent", "emergency", "short", "long"]);
    expect(byFund(lines)).toEqual({ rent: 280000, emergency: 50000, short: 85000, long: 85000 });
    // Far from its target, it takes its share: 50% of 220_000.
    expect(byFund(suggestClientSplit(needsSome(), profile(), 500000, TODAY)).emergency).toBe(
      110000,
    );
    expect(
      byFund(
        suggestClientSplit(needsSome(), profile({ clientEmergencySharePct: 0 }), 500000, TODAY),
      ).emergency,
    ).toBeUndefined();
  });

  it("splits investing by the short-term share", () => {
    const lines = suggestClientSplit(nearlyFull, profile(), 500001, TODAY);
    expect(byFund(lines)).toMatchObject({ short: 85000, long: 85001 });
    const quarter = suggestClientSplit(
      nearlyFull,
      profile({ shortTermSharePct: 25 }),
      500000,
      TODAY,
    );
    expect(byFund(quarter)).toMatchObject({ short: 42500, long: 127500 });
  });

  it("leaves out a pot with no fund", () => {
    const lines = suggestClientSplit(nearlyFull, profile({ shortTermFundId: "" }), 500000, TODAY);
    expect(byFund(lines)).toEqual({ rent: 280000, emergency: 50000, long: 85000 });
  });

  it("gives rent nothing when its goal needs setting up", () => {
    const d = data({ funds: [fund("rent", "rent"), fund("short", "wealth")] });
    const lines = suggestClientSplit(d, profile({ longTermFundId: "" }), 100000, TODAY);
    expect(lines).toEqual([{ fundId: "short", label: "short", amountMinor: 50000 }]);
  });

  it("gives one line when both pots are the same fund", () => {
    const lines = suggestClientSplit(
      nearlyFull,
      profile({ longTermFundId: "short" }),
      500001,
      TODAY,
    );
    expect(lines.map((l) => [l.fundId, l.amountMinor])).toEqual([
      ["rent", 280000],
      ["emergency", 50000],
      ["short", 170001],
    ]);
  });

  it("leaves out an archived pot", () => {
    const d = data({
      txns: nearlyFull.txns,
      expected: smallTopUp(),
      funds: data().funds.map((f) => (f.id === "long" ? { ...f, archived: true } : f)),
    });
    expect(byFund(suggestClientSplit(d, profile(), 500000, TODAY))).toEqual({
      rent: 280000,
      emergency: 50000,
      short: 85000,
    });
  });

  it("adds up to the amount or less", () => {
    for (const amount of [0, 1, 99, 280000, 280001, 333333, 500000, 9999999]) {
      for (const d of [needsSome(), nearlyFull]) {
        const lines = suggestClientSplit(d, profile(), amount, TODAY);
        const total = lines.reduce((acc, l) => acc + l.amountMinor, 0);
        expect(total).toBeLessThanOrEqual(amount);
        expect(lines.every((l) => l.amountMinor > 0)).toBe(true);
      }
    }
  });
});

const bill = (id: string, fields: Partial<Bill> = {}): Bill => ({
  ...stamp,
  id,
  kind: "bill",
  name: id,
  type: "fixed",
  amountMinor: 10000,
  dueDay: 5,
  category: id,
  archived: false,
  ...fields,
});

describe("bills, setting aside and months covered", () => {
  const today = "2026-12-06";
  const linesOf = (plan: ReturnType<typeof paydayPlan>) => plan.lines.map((l) => l.key);

  it("puts the active bills on one line after rent", () => {
    const d = data({
      bills: [
        bill("ECG", { type: "prepaid", amountMinor: 30000, dueDay: 0 }),
        bill("Internet", { amountMinor: 25000 }),
        bill("Old gym", { amountMinor: 99900, archived: true }),
      ],
    });
    const plan = paydayPlan(d, profile(), "2026-12", today);
    expect(linesOf(plan)).toEqual([
      "rent",
      "bills",
      "transport",
      "upkeep",
      "savings",
      "shortTerm",
      "longTerm",
    ]);
    expect(plan.lines.find((l) => l.key === "bills")).toMatchObject({
      label: "Bills and utilities",
      amountMinor: 55000,
      fundId: "",
    });
  });

  it("leaves bill spending out of upkeep, whatever the category's case", () => {
    const txns = ["2026-10", "2026-11"].flatMap((m) => [
      txn("expense", `${m}-03`, 30000, { category: "ecg" }),
      txn("expense", `${m}-04`, 50000, { category: "Food" }),
      txn("expense", `${m}-05`, 20000, { category: "Transport" }),
    ]);
    const bills = [bill("ECG", { type: "prepaid", amountMinor: 30000, dueDay: 0 })];
    expect(livingAverages(txns, profile(), "2026-12", bills)).toEqual({
      transportMinor: 20000,
      upkeepMinor: 50000,
      basedOnMonths: 2,
    });
    // An archived bill's category is ordinary upkeep again.
    expect(
      livingAverages(txns, profile(), "2026-12", [{ ...bills[0], archived: true }]).upkeepMinor,
    ).toBe(80000);
  });

  it("never cuts bills: what they lack is part of the shortfall", () => {
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 150000 }] });
    const plan = paydayPlan(
      data({ bills: [bill("Internet", { amountMinor: 30000 })] }),
      p,
      "2026-12",
      today,
    );
    expect(amounts(plan)).toMatchObject({ rent: 225000, bills: 30000, transport: 0, upkeep: 0 });
    expect(plan.shortfallMinor).toBe(265000);
  });

  it("sets aside for each goal fund, soonest date first", () => {
    const funds = [
      ...data().funds,
      // GH₵ 6,000 by 1 June: six paydays (Dec to May), GH₵ 1,000 each.
      fund("phone", "goal", { name: "Phone", targetMinor: 600000, targetDate: "2027-06-01" }),
      // GH₵ 1,000 by 1 Feb, GH₵ 400 saved: two paydays, GH₵ 300 each.
      fund("insurance", "goal", {
        name: "Car insurance",
        targetMinor: 100000,
        targetDate: "2027-02-01",
      }),
      // A monthly amount and no date.
      fund("house", "goal", { name: "House", monthlyMinor: 50000 }),
      // Reached, past, archived, or nothing to go on: nothing set aside.
      fund("done", "goal", { targetMinor: 1000, targetDate: "2027-06-01" }),
      fund("past", "goal", { targetMinor: 50000, targetDate: "2026-11-30" }),
      fund("gone", "goal", { monthlyMinor: 50000, archived: true }),
      fund("idle", "goal"),
    ];
    const txns = [
      txn("opening", "2026-11-01", 40000, { fundId: "insurance" }),
      txn("opening", "2026-11-01", 1000, { fundId: "done" }),
    ];
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 1000000 }] });
    const plan = paydayPlan(data({ funds, txns }), p, "2026-12", today);
    const aside = plan.lines.find((l) => l.key === "setAside")!;
    expect(aside.label).toBe("Set aside");
    expect(aside.parts).toEqual([
      { fundId: "insurance", label: "Car insurance", amountMinor: 30000, wantedMinor: 30000 },
      { fundId: "phone", label: "Phone", amountMinor: 100000, wantedMinor: 100000 },
      { fundId: "house", label: "House", amountMinor: 50000, wantedMinor: 50000 },
    ]);
    expect(aside.amountMinor).toBe(180000);
    expect(linesOf(plan).indexOf("setAside")).toBe(linesOf(plan).indexOf("savings") + 1);
  });

  it("sets nothing aside for a goal fund the plan already pays as rent or a pot", () => {
    const funds = [
      fund("rent", "goal", { targetMinor: 1200000, targetDate: "2027-02-01" }),
      fund("emergency", "emergency"),
      fund("short", "goal", { monthlyMinor: 50000 }),
      fund("long", "goal", { monthlyMinor: 50000 }),
      fund("car", "goal", { name: "Car", monthlyMinor: 50000 }),
    ];
    const plan = paydayPlan(data({ funds }), profile(), "2026-12", today);
    expect(plan.lines.find((l) => l.key === "setAside")?.parts?.map((p) => p.fundId)).toEqual([
      "car",
    ]);
  });

  it("never sets aside more than a monthly goal still needs", () => {
    const funds = [
      ...data().funds,
      fund("car", "goal", { name: "Car", targetMinor: 100000, monthlyMinor: 80000 }),
    ];
    const txns = [txn("opening", "2026-11-01", 50000, { fundId: "car" })];
    const plan = paydayPlan(data({ funds, txns }), profile(), "2026-12", today);
    expect(plan.lines.find((l) => l.key === "setAside")?.parts?.[0].amountMinor).toBe(50000);
  });

  it("cuts setting aside before emergency savings, latest goal first", () => {
    const funds = [
      ...data().funds,
      fund("soon", "goal", { name: "Soon", targetMinor: 100000, targetDate: "2027-01-10" }),
      fund("later", "goal", { name: "Later", monthlyMinor: 200000 }),
    ];
    // Salary 6,000: rent 1,400, transport 400, upkeep 1,200, savings 1,200 leave 1,800.
    const plan = paydayPlan(data({ funds, expected: smallTopUp() }), profile(), "2026-12", today);
    const aside = plan.lines.find((l) => l.key === "setAside")!;
    expect(aside.parts).toEqual([
      { fundId: "soon", label: "Soon", amountMinor: 100000, wantedMinor: 100000 },
      { fundId: "later", label: "Later", amountMinor: 80000, wantedMinor: 200000 },
    ]);
    expect(aside).toMatchObject({ amountMinor: 180000, reducedFromMinor: 300000 });
    expect(amounts(plan)).toMatchObject({ savings: 120000, shortTerm: 0, longTerm: 0 });
    expect(plan.shortfallMinor).toBe(0);
  });

  it("gives every cedi a job: the lines add up to the salary", () => {
    const funds = [...data().funds, fund("car", "goal", { monthlyMinor: 30000 })];
    const plan = paydayPlan(
      data({ funds, bills: [bill("Water", { amountMinor: 12345 })] }),
      profile(),
      "2026-12",
      today,
    );
    expect(plan.lines.reduce((a, l) => a + l.amountMinor, 0)).toBe(plan.salaryMinor);
  });

  it("counts bills in the monthly costs, and the emergency fund in months covered", () => {
    const d = data({
      bills: [bill("Internet", { amountMinor: 50000 })],
      txns: [txn("opening", "2026-11-01", 465000, { fundId: "emergency" })],
    });
    const plan = paydayPlan(d, profile(), "2026-12", today);
    // Rent 1,000 a month + bills 500 + transport 400 + upkeep 1,200 = GH₵ 3,100.
    expect(plan.emergency).toEqual({
      targetMinor: 930000,
      balanceMinor: 465000,
      monthlyCostsMinor: 310000,
      monthsCovered: 1.5,
    });
  });

  it("rounds months covered down, so it never claims a month not yet saved", () => {
    const d = data({ txns: [txn("opening", "2026-11-01", 259999, { fundId: "emergency" })] });
    expect(paydayPlan(d, profile(), "2026-12", today).emergency.monthsCovered).toBe(0.9);
  });
});

describe("goal priority and inflation", () => {
  const today = "2026-12-06";
  const asideOf = (plan: ReturnType<typeof paydayPlan>) =>
    plan.lines.find((l) => l.key === "setAside")!;

  it("grows a dated target by its yearly inflation, rounded up to the cedi", () => {
    const house = fund("house", "goal", {
      targetMinor: 1000000,
      targetDate: "2028-12-06",
      inflationPct: 10,
    });
    expect(inflatedTarget(house, today)).toBe(1210200);
    expect(inflatedTarget({ ...house, targetDate: "2027-12-06", inflationPct: 5.4 }, today)).toBe(
      1054000,
    );
  });

  it("leaves the target alone with no rate, no date, or a date already here", () => {
    const base = fund("car", "goal", { targetMinor: 1000000, targetDate: "2028-12-06" });
    expect(inflatedTarget(base, today)).toBe(1000000);
    expect(inflatedTarget({ ...base, inflationPct: 0 }, today)).toBe(1000000);
    expect(inflatedTarget({ ...base, targetDate: "", inflationPct: 10 }, today)).toBe(1000000);
    expect(inflatedTarget({ ...base, targetDate: "2026-12-01", inflationPct: 10 }, today)).toBe(
      1000000,
    );
  });

  it("sets aside toward the inflated target", () => {
    const funds = [
      ...data().funds,
      // GH₵ 6,000 by 1 June at 10% a year is GH₵ 6,284: six paydays of GH₵ 1,048.
      fund("phone", "goal", {
        name: "Phone",
        targetMinor: 600000,
        targetDate: "2027-06-01",
        inflationPct: 10,
      }),
    ];
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 1000000 }] });
    expect(asideOf(paydayPlan(data({ funds }), p, "2026-12", today)).parts?.[0]).toMatchObject({
      fundId: "phone",
      wantedMinor: 104800,
    });
  });

  it("funds a higher priority goal first, whatever its date", () => {
    const funds = [
      ...data().funds,
      fund("soon", "goal", { name: "Soon", targetMinor: 100000, targetDate: "2027-01-10" }),
      fund("later", "goal", { name: "Later", monthlyMinor: 200000, priority: 1 }),
      fund("low", "goal", { name: "Low", monthlyMinor: 1000, priority: 3 }),
    ];
    const p = profile({ salaries: [{ from: "2026-12", amountMinor: 1000000 }] });
    expect(
      asideOf(paydayPlan(data({ funds }), p, "2026-12", today)).parts?.map((x) => x.fundId),
    ).toEqual(["later", "soon", "low"]);
  });

  it("cuts the lowest priority goal first", () => {
    const funds = [
      ...data().funds,
      fund("soon", "goal", { name: "Soon", targetMinor: 100000, targetDate: "2027-01-10" }),
      fund("later", "goal", { name: "Later", monthlyMinor: 200000, priority: 1 }),
    ];
    // 1,800 is left for setting aside (see the cut test above).
    expect(
      asideOf(paydayPlan(data({ funds, expected: smallTopUp() }), profile(), "2026-12", today))
        .parts,
    ).toEqual([
      { fundId: "later", label: "Later", amountMinor: 180000, wantedMinor: 200000 },
      { fundId: "soon", label: "Soon", amountMinor: 0, wantedMinor: 100000 },
    ]);
  });
});

describe("client money into goals", () => {
  const TODAY = "2026-12-06";
  const byFund = (lines: ReturnType<typeof suggestClientSplit>) =>
    Object.fromEntries(lines.map((l) => [l.fundId, l.amountMinor]));
  // Rent still needs 280_000; the emergency fund lacks only 50_000.
  const withGoals = (goals: Fund[]) =>
    data({
      funds: [...data().funds, ...goals],
      txns: [txn("opening", "2026-10-01", 730000, { fundId: "emergency" })],
      expected: smallTopUp(),
    });

  it("gives each goal a payday's worth after rent and emergency, before the pots", () => {
    const d = withGoals([fund("car", "goal", { name: "Car", monthlyMinor: 50000 })]);
    const lines = suggestClientSplit(d, profile(), 500000, TODAY);
    expect(lines.map((l) => l.fundId)).toEqual(["rent", "emergency", "car", "short", "long"]);
    expect(byFund(lines)).toEqual({
      rent: 280000,
      emergency: 50000,
      car: 50000,
      short: 60000,
      long: 60000,
    });
  });

  it("fills goals in priority order while the money lasts", () => {
    const d = withGoals([
      fund("car", "goal", { name: "Car", monthlyMinor: 100000, priority: 3 }),
      fund("house", "goal", { name: "House", monthlyMinor: 150000, priority: 1 }),
    ]);
    // 170_000 is left after rent and emergency: House takes 150_000, Car the last 20_000.
    expect(byFund(suggestClientSplit(d, profile(), 500000, TODAY))).toEqual({
      rent: 280000,
      emergency: 50000,
      house: 150000,
      car: 20000,
    });
  });

  it("gives a goal no more than it still needs", () => {
    const d = withGoals([fund("car", "goal", { targetMinor: 30000, monthlyMinor: 50000 })]);
    expect(byFund(suggestClientSplit(d, profile(), 500000, TODAY)).car).toBe(30000);
  });
});

describe("client money into goals: edges", () => {
  const TODAY = "2026-12-06";
  const byFund = (lines: ReturnType<typeof suggestClientSplit>) =>
    Object.fromEntries(lines.map((l) => [l.fundId, l.amountMinor]));
  const withGoals = (goals: Fund[], txns: Txn[] = []) =>
    data({
      funds: [...data().funds, ...goals],
      txns: [txn("opening", "2026-10-01", 730000, { fundId: "emergency" }), ...txns],
      expected: smallTopUp(),
    });

  it("still gives a goal its payday's worth when the salary had to cut it", () => {
    const d = withGoals([fund("car", "goal", { monthlyMinor: 50000 })]);
    // A salary of GH₵ 1,000 leaves nothing for setting aside.
    const small = profile({ salaries: [{ from: "2026-12", amountMinor: 100000 }] });
    expect(byFund(suggestClientSplit(d, small, 500000, TODAY)).car).toBe(50000);
  });

  it("gives nothing to goals that are reached, past their date, or archived", () => {
    const d = withGoals(
      [
        fund("done", "goal", { targetMinor: 10000, monthlyMinor: 50000 }),
        fund("past", "goal", { targetMinor: 50000, targetDate: "2026-11-30" }),
        fund("gone", "goal", { monthlyMinor: 50000, archived: true }),
      ],
      [txn("opening", "2026-10-01", 10000, { fundId: "done" })],
    );
    const lines = suggestClientSplit(d, profile(), 500000, TODAY);
    expect(lines.map((l) => l.fundId)).toEqual(["rent", "emergency", "short", "long"]);
  });

  it("asks of an inflating goal what its inflated target needs", () => {
    const d = withGoals([
      fund("phone", "goal", { targetMinor: 600000, targetDate: "2027-06-01", inflationPct: 10 }),
    ]);
    expect(byFund(suggestClientSplit(d, profile(), 500000, TODAY)).phone).toBe(104800);
  });
});

describe("inflatedTarget on the server", () => {
  it("matches the client for every rate and date", () => {
    const today = "2026-12-06";
    for (const inflationPct of [0, 0.1, 2.5, 5.4, 9.7, 14.4, 30])
      for (const targetDate of ["", "2026-12-06", "2026-12-07", "2027-06-01", "2031-02-28"])
        for (const targetMinor of [0, 1, 99999, 1000000, 123456789]) {
          const f = fund("g", "goal", { targetMinor, targetDate, inflationPct });
          expect(serverPlan.inflatedTarget(f, today), JSON.stringify(f)).toBe(
            inflatedTarget(f, today),
          );
        }
  });

  it("doesn't round a cedi up for a float error", () => {
    // 1,000.00 at 10% for one 365.25-day year is exactly 1,100.00.
    const f = fund("g", "goal", {
      targetMinor: 100000,
      targetDate: "2027-12-06",
      inflationPct: 10,
    });
    expect(inflatedTarget(f, "2026-12-06")).toBeLessThanOrEqual(110000);
  });
});

describe("paydayPlan on a monthly money plan", () => {
  const TODAY = "2026-12-10";
  const pot = (
    id: string,
    role: MoneyPot["role"],
    monthlyMinor: number,
    fields: Partial<MoneyPot> = {},
  ): MoneyPot => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    role,
    monthlyMinor,
    location: "bank",
    fundId: "",
    targetMinor: 0,
    dueDate: "",
    everyMonths: 0,
    ...fields,
  });
  // Made-up figures that add up to the salary, 500_000.
  const moneyPlan = (fields: Partial<MoneyPlan> = {}): MoneyPlan => ({
    ...stamp,
    id: "moneyplan-2027-01",
    kind: "moneyplan",
    startsOn: "2027-01",
    salaryMinor: 500000,
    pots: [
      pot("rent", "rent", 120000, { fundId: "rent", location: "achieve" }),
      pot("emergency", "emergency", 50000, { fundId: "emergency", targetMinor: 250000 }),
      pot("light", "bills", 20000, { location: "momo" }),
      pot("internet", "bills", 30000),
      pot("transport", "transport", 40000, { location: "cash" }),
      pot("market", "upkeep", 100000, { location: "cash" }),
      pot("fun", "personal", 40000),
      pot("personal-care", "goal", 30000, {
        name: "Personal care",
        fundId: "skin",
        location: "achieve",
        everyMonths: 3,
      }),
      pot("gas", "goal", 20000, { location: "achieve", everyMonths: 3 }),
      pot("invest", "invest", 50000, { fundId: "short", location: "achieve" }),
    ],
    raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
    gigRule: { investPct: 70 },
    ...fields,
  });
  const withPlan = (fields: Partial<FinanceData> = {}) =>
    data({
      funds: [...data().funds, fund("skin", "goal")],
      // A bill outside the pots isn't paid twice.
      bills: [
        {
          ...stamp,
          id: "bill-water",
          kind: "bill",
          name: "Water",
          category: "Water",
          type: "fixed",
          amountMinor: 9900,
          dueDay: 5,
          archived: false,
        },
      ],
      moneyPlans: [moneyPlan()],
      expected: smallTopUp(),
      ...fields,
    });
  const byKey = (p: ReturnType<typeof clientPaydayPlan>) =>
    Object.fromEntries(p.lines.map((l) => [l.key, l]));

  it("builds the lines from the plan's pots, in order, with what they came from", () => {
    const plan = paydayPlan(withPlan(), profile(), "2027-01", TODAY);
    expect(plan.salaryMinor).toBe(500000);
    expect(plan.shortfallMinor).toBe(0);
    expect(plan.lines.map((l) => [l.key, l.label, l.amountMinor, l.fundId])).toEqual([
      ["rent", "Rent", 120000, "rent"],
      ["bills", "Bills and utilities", 50000, ""],
      ["transport", "Transport", 40000, ""],
      ["upkeep", "Upkeep", 140000, ""],
      ["savings", "Savings", 50000, "emergency"],
      ["setAside", "Set aside", 50000, ""],
      ["shortTerm", "Investing", 50000, "short"],
      ["longTerm", "Long-term", 0, "long"],
    ]);
    const lines = byKey(plan);
    expect(lines.upkeep.pots).toEqual([
      { potId: "market", name: "Market", amountMinor: 100000, fundId: "" },
      { potId: "fun", name: "Fun", amountMinor: 40000, fundId: "" },
    ]);
    // Only goal pots with a fund become parts.
    expect(lines.setAside.parts).toEqual([
      { fundId: "skin", label: "Personal care", amountMinor: 30000, wantedMinor: 30000 },
    ]);
    expect(lines.rent).toMatchObject({ suggestedMinor: 120000, overridden: false });
    expect(plan.lines.every((l) => l.reducedFromMinor === null)).toBe(true);
    // The emergency goal is the pot's target.
    expect(plan.emergency.targetMinor).toBe(250000);
    // Rent needs 140_000 a payday; the pot gives 120_000.
    expect(plan.rentLineShortMinor).toBe(20000);
    expect(plan.rent?.atRisk).toBe(true);
  });

  it("sends a full emergency pot's money to investing", () => {
    const d = withPlan({ txns: [txn("opening", "2026-11-01", 250000, { fundId: "emergency" })] });
    const plan = paydayPlan(d, profile(), "2027-01", TODAY);
    const lines = byKey(plan);
    expect(lines.savings).toBeUndefined();
    expect(lines.shortTerm.amountMinor).toBe(100000);
    expect(plan.emergency).toMatchObject({ targetMinor: 250000, balanceMinor: 250000 });
  });

  it("keeps the months-based emergency goal when the pot has no target", () => {
    const pots = moneyPlan().pots.map((p) =>
      p.role === "emergency" ? { ...p, targetMinor: 0 } : p,
    );
    const onPlan = paydayPlan(
      withPlan({ moneyPlans: [moneyPlan({ pots })] }),
      profile(),
      "2027-01",
      TODAY,
    );
    const old = paydayPlan(withPlan({ moneyPlans: [] }), profile(), "2027-01", TODAY);
    expect(onPlan.emergency).toEqual(old.emergency);
  });

  it("uses the latest plan started by the month, on the server too", () => {
    // Market takes the salary change, so each plan still adds up.
    const withMarket = (startsOn: string, salaryMinor: number) =>
      moneyPlan({
        id: `moneyplan-${startsOn}`,
        startsOn,
        salaryMinor,
        pots: moneyPlan().pots.map((p) =>
          p.id === "market" ? { ...p, monthlyMinor: 100000 + salaryMinor - 500000 } : p,
        ),
      });
    // Out of order on purpose.
    const moneyPlans = [
      withMarket("2027-03", 600000),
      withMarket("2026-11", 450000),
      withMarket("2027-01", 520000),
    ];
    const plan = paydayPlan(withPlan({ moneyPlans }), profile(), "2027-02", TODAY);
    expect(plan.salaryMinor).toBe(520000);
    expect(byKey(plan).upkeep.amountMinor).toBe(160000);
  });

  it("works as before in a month before the plan starts", () => {
    const before = paydayPlan(withPlan(), profile(), "2026-12", TODAY);
    expect(before).toEqual(paydayPlan(withPlan({ moneyPlans: [] }), profile(), "2026-12", TODAY));
    expect(before.lines.find((l) => l.key === "rent")?.label).toBe("Rent top-up");
  });

  it("still applies the month's changes to rent, transport, upkeep and savings", () => {
    const plans: PlanMonth[] = [
      {
        ...stamp,
        id: "plan-2027-01",
        kind: "plan",
        month: "2027-01",
        overrides: { rentMinor: 140000, transportMinor: 60000 },
      },
    ];
    const lines = byKey(paydayPlan(withPlan({ plans }), profile(), "2027-01", TODAY));
    expect(lines.transport).toMatchObject({
      amountMinor: 60000,
      suggestedMinor: 40000,
      overridden: true,
    });
    expect(lines.rent).toMatchObject({ amountMinor: 140000, overridden: true });
  });

  const month = (overrides: PlanMonth["overrides"]): PlanMonth[] => [
    { ...stamp, id: "plan-2027-01", kind: "plan", month: "2027-01", overrides },
  ];
  const total = (p: ReturnType<typeof clientPaydayPlan>) =>
    p.lines.reduce((acc, l) => acc + l.amountMinor, 0);

  it("takes a raised line's extra from investing, so the lines still make the salary", () => {
    // The January push: rent 20_000 above its pot.
    const plan = paydayPlan(
      withPlan({ plans: month({ rentMinor: 140000 }) }),
      profile(),
      "2027-01",
      TODAY,
    );
    expect(total(plan)).toBe(500000);
    expect(plan.shortfallMinor).toBe(0);
    expect(byKey(plan).shortTerm).toMatchObject({ amountMinor: 30000, reducedFromMinor: 50000 });
    expect(byKey(plan).shortTerm.pots).toEqual([
      { potId: "invest", name: "Invest", amountMinor: 30000, fundId: "short" },
    ]);
  });

  it("gives what a lowered line frees to investing", () => {
    const plan = paydayPlan(
      withPlan({ plans: month({ transportMinor: 10000 }) }),
      profile(),
      "2027-01",
      TODAY,
    );
    expect(total(plan)).toBe(500000);
    expect(byKey(plan).shortTerm).toMatchObject({ amountMinor: 80000, reducedFromMinor: null });
    expect(byKey(plan).shortTerm.pots?.[0].amountMinor).toBe(80000);
  });

  it("then cuts set aside (last goal first) and savings, and the rest is a shortfall", () => {
    const plan = paydayPlan(
      withPlan({ plans: month({ rentMinor: 300000 }) }),
      profile(),
      "2027-01",
      TODAY,
    );
    const lines = byKey(plan);
    // 180_000 over: investing 50_000, set aside 50_000 and savings 50_000 give way.
    expect(plan.shortfallMinor).toBe(30000);
    expect(total(plan)).toBe(530000);
    expect(lines.shortTerm).toMatchObject({ amountMinor: 0, reducedFromMinor: 50000 });
    expect(lines.setAside).toMatchObject({ amountMinor: 0, reducedFromMinor: 50000 });
    expect(lines.setAside.parts).toEqual([
      { fundId: "skin", label: "Personal care", amountMinor: 0, wantedMinor: 30000 },
    ]);
    expect(lines.savings).toMatchObject({ amountMinor: 0, reducedFromMinor: 50000 });
    expect(lines.rent.amountMinor).toBe(300000);
  });

  it("cuts the last goal pot first when set aside only partly gives way", () => {
    // 80_000 over: investing 50_000, then 30_000 of set aside: gas 20_000, personal care 10_000.
    const lines = byKey(
      paydayPlan(withPlan({ plans: month({ rentMinor: 200000 }) }), profile(), "2027-01", TODAY),
    );
    expect(lines.setAside.pots?.map((p) => p.amountMinor)).toEqual([20000, 0]);
    expect(lines.setAside.parts).toEqual([
      { fundId: "skin", label: "Personal care", amountMinor: 20000, wantedMinor: 30000 },
    ]);
    expect(lines.savings.amountMinor).toBe(50000);
  });

  it("spreads a changed line over its pots, so each fund still gets its part", () => {
    const pots = moneyPlan().pots.map((p) =>
      p.id === "market" ? { ...p, monthlyMinor: 60000 } : p,
    );
    pots.push(pot("buffer", "emergency", 30000, { fundId: "long" }));
    const plan = paydayPlan(
      withPlan({ moneyPlans: [moneyPlan({ pots })], plans: month({ savingsMinor: 40000 }) }),
      profile(),
      "2027-01",
      TODAY,
    );
    expect(byKey(plan).savings.pots?.map((p) => [p.fundId, p.amountMinor])).toEqual([
      ["emergency", 25000],
      ["long", 15000],
    ]);
    expect(total(plan)).toBe(500000);
  });

  it("judges rent on the plan's rent pot, not the profile salary", () => {
    const pots = moneyPlan().pots.map((p) =>
      p.role === "rent"
        ? { ...p, monthlyMinor: 140000 }
        : p.id === "market"
          ? { ...p, monthlyMinor: 80000 }
          : p,
    );
    // A profile salary far too small for rent: the plan's pot still covers it.
    const covered = paydayPlan(
      withPlan({ moneyPlans: [moneyPlan({ pots })] }),
      profile({ salaries: [{ from: "2026-01", amountMinor: 100000 }] }),
      "2027-01",
      TODAY,
    );
    expect(covered.rentLineShortMinor).toBe(0);
    expect(covered.rent?.atRisk).toBe(false);
    // Below what rent needs a payday: at risk.
    const short = paydayPlan(withPlan(), profile(), "2027-01", TODAY);
    expect(short.rent?.atRisk).toBe(true);
    // Late money rent still counts on: at risk even with the pot covering it.
    const late = paydayPlan(
      withPlan({
        moneyPlans: [moneyPlan({ pots })],
        expected: [expected({ expectedDate: "2026-12-05", amountMinor: 920000 })],
      }),
      profile(),
      "2027-01",
      TODAY,
    );
    expect(late.rent?.atRisk).toBe(true);
  });

  it("leaves out a line whose pots come to nothing", () => {
    const pots = moneyPlan().pots.filter((p) => p.role !== "bills");
    const lines = byKey(
      paydayPlan(withPlan({ moneyPlans: [moneyPlan({ pots })] }), profile(), "2027-01", TODAY),
    );
    expect(lines.bills).toBeUndefined();
  });

  it("splits client money by the plan's gig rule", () => {
    const d = withPlan({ txns: [txn("opening", "2026-11-01", 230000, { fundId: "emergency" })] });
    // Emergency lacks 20_000; 70% of the 80_000 left is invested; rent gets half the rest.
    expect(suggestClientSplit(d, profile(), 100000, "2027-01-05")).toEqual([
      { fundId: "emergency", label: "emergency", amountMinor: 20000 },
      { fundId: "short", label: "short", amountMinor: 56000 },
      { fundId: "rent", label: "rent", amountMinor: 12000 },
    ]);
  });

  it("fills an emergency pot with no target up to the payday plan's months-based target", () => {
    const pots = moneyPlan().pots.map((p) =>
      p.role === "emergency" ? { ...p, targetMinor: 0 } : p,
    );
    const d = withPlan({
      moneyPlans: [moneyPlan({ pots })],
      txns: [txn("opening", "2026-11-01", 280000, { fundId: "emergency" })],
    });
    // Three months of 90_000 rent, 9_900 bills, 40_000 transport and 120_000
    // upkeep is 779_700, so the fund lacks 499_700: all of it goes there.
    expect(suggestClientSplit(d, profile(), 100000, "2027-01-05")).toEqual([
      { fundId: "emergency", label: "emergency", amountMinor: 100000 },
    ]);
  });

  it("pays a changed or freed line with no pots into the profile's fund for it", () => {
    const pots = moneyPlan().pots.filter((p) => !["rent", "emergency", "invest"].includes(p.role));
    pots.push(pot("spare", "upkeep", 220000));
    const plan = paydayPlan(
      withPlan({
        moneyPlans: [moneyPlan({ pots })],
        plans: month({ rentMinor: 100000, savingsMinor: 30000, upkeepMinor: 200000 }),
      }),
      profile(),
      "2027-01",
      TODAY,
    );
    const lines = byKey(plan);
    expect(lines.rent).toMatchObject({ amountMinor: 100000, fundId: "rent", pots: [] });
    expect(lines.savings).toMatchObject({ amountMinor: 30000, fundId: "emergency", pots: [] });
    // Upkeep lowered from 360_000 to 200_000: 160_000 freed, less the 130_000 taken.
    expect(lines.shortTerm).toMatchObject({ amountMinor: 30000, fundId: "short", pots: [] });
    expect(total(plan)).toBe(500000);
  });

  it("leaves a line with no pots as cash when the profile has no fund for it", () => {
    const pots = moneyPlan().pots.filter((p) => p.role !== "invest");
    pots.push(pot("spare", "upkeep", 50000));
    const lines = byKey(
      paydayPlan(
        withPlan({
          moneyPlans: [moneyPlan({ pots })],
          plans: month({ transportMinor: 10000 }),
          funds: [...data().funds, fund("skin", "goal"), fund("rainy", "emergency")],
        }),
        profile({ shortTermFundId: "" }),
        "2027-01",
        TODAY,
      ),
    );
    expect(lines.shortTerm).toMatchObject({ amountMinor: 30000, fundId: "" });
  });

  it("works the same as before the plan for client money in an earlier month", () => {
    const d = withPlan();
    expect(suggestClientSplit(d, profile(), 100000, TODAY)).toEqual(
      suggestClientSplit(withPlan({ moneyPlans: [] }), profile(), 100000, TODAY),
    );
  });
});
