import { describe, expect, it } from "vitest";
import type { FinanceData, Fund, MoneyPlan, MoneyPot, PotRole, Txn } from "@/types/finance";
import {
  ROLE_LINE,
  STARTER_POTS,
  activeMoneyPlan,
  effectivePots,
  gigSplit,
  paydayChecklist,
  planSummary,
  potStatus,
  raisePreview,
} from "./moneyPlan";

// Every figure here is made up.
const stamp = { scope: "me" as const, createdAt: "", updatedAt: "" };

const pot = (
  id: string,
  role: PotRole,
  monthlyMinor: number,
  extra: Partial<MoneyPot> = {},
): MoneyPot => ({
  id,
  name: id,
  role,
  monthlyMinor,
  location: "bank",
  fundId: "",
  targetMinor: 0,
  dueDate: "",
  everyMonths: 0,
  ...extra,
});

const basePots = (): MoneyPot[] => [
  pot("rent", "rent", 100000, { location: "achieve", fundId: "f-rent" }),
  pot("emergency", "emergency", 50000, { fundId: "f-em", targetMinor: 250000 }),
  pot("light", "bills", 20000, { location: "momo" }),
  pot("transport", "transport", 30000, { location: "cash" }),
  pot("market", "upkeep", 60000, { location: "cash" }),
  pot("me", "personal", 25000),
  pot("personal-care", "goal", 15000, {
    location: "achieve",
    fundId: "f-skin",
    dueDate: "2027-01-31",
    everyMonths: 3,
  }),
  pot("tbill", "invest", 100000, { location: "achieve", fundId: "f-inv" }),
];

const plan = (pots = basePots(), startsOn = "2027-01"): MoneyPlan => ({
  ...stamp,
  id: `moneyplan-${startsOn}`,
  kind: "moneyplan",
  startsOn,
  salaryMinor: pots.reduce((a, p) => a + p.monthlyMinor, 0),
  pots,
  raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
  gigRule: { investPct: 50 },
});

const fund = (id: string, extra: Partial<Fund> = {}): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name: id,
  group: "goal",
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
  ...extra,
});

const opening = (fundId: string, amountMinor: number): Txn => ({
  ...stamp,
  id: `t-${fundId}`,
  kind: "txn",
  type: "opening",
  date: "2027-01-01",
  amountMinor,
  fundId,
  toFundId: "",
  category: "",
  note: "",
});

const data = (balances: Record<string, number> = {}): FinanceData => ({
  funds: [
    fund("f-rent", { group: "rent", targetMinor: 1200000, targetDate: "2027-07-01" }),
    fund("f-em", { group: "emergency" }),
    fund("f-skin"),
    fund("f-inv", { group: "wealth" }),
  ],
  txns: Object.entries(balances).map(([id, minor]) => opening(id, minor)),
  budgets: [],
  expected: [],
  profile: null,
  plans: [],
  moneyPlans: [],
  version: null,
});

const amounts = (pots: MoneyPot[]) => Object.fromEntries(pots.map((p) => [p.id, p.monthlyMinor]));

describe("activeMoneyPlan", () => {
  const plans = [plan(basePots(), "2027-04"), plan(basePots(), "2027-01")];
  it("takes the latest plan starting on or before the month", () => {
    expect(activeMoneyPlan(plans, "2027-03")?.startsOn).toBe("2027-01");
    expect(activeMoneyPlan(plans, "2027-04")?.startsOn).toBe("2027-04");
  });
  it("is null before the first plan", () => {
    expect(activeMoneyPlan(plans, "2026-12")).toBeNull();
    expect(activeMoneyPlan([], "2027-01")).toBeNull();
  });
});

describe("ROLE_LINE and STARTER_POTS", () => {
  it("maps every role to a payday line", () => {
    expect(ROLE_LINE).toEqual({
      rent: "rent",
      emergency: "savings",
      bills: "bills",
      transport: "transport",
      upkeep: "upkeep",
      personal: "upkeep",
      goal: "setAside",
      invest: "shortTerm",
    });
  });
  it("starts with nine empty pots with unique ids", () => {
    expect(STARTER_POTS.map((p) => [p.name, p.role, p.location, p.everyMonths])).toEqual([
      ["Rent", "rent", "achieve", 0],
      ["Emergency money", "emergency", "bank", 0],
      ["Food", "upkeep", "cash", 0],
      ["Transport", "transport", "cash", 0],
      ["Electricity", "bills", "momo", 0],
      ["Internet", "bills", "bank", 0],
      ["Personal care", "goal", "achieve", 3],
      ["Household", "goal", "achieve", 3],
      ["Extras", "upkeep", "bank", 0],
    ]);
    expect(new Set(STARTER_POTS.map((p) => p.id)).size).toBe(9);
    expect(STARTER_POTS.every((p) => p.monthlyMinor === 0 && p.targetMinor === 0)).toBe(true);
  });
});

describe("planSummary", () => {
  it("splits saved from costs and leaves nothing unallocated", () => {
    expect(planSummary(plan())).toEqual({
      salaryMinor: 400000,
      savedMinor: 265000,
      costsMinor: 135000,
      unallocatedMinor: 0,
    });
  });
  it("shows what has no pot", () => {
    expect(planSummary({ ...plan(), salaryMinor: 400001 }).unallocatedMinor).toBe(1);
  });
});

describe("potStatus", () => {
  const p = plan();
  const by = (id: string) => p.pots.find((x) => x.id === id)!;

  it("rolls a three-monthly goal to its next due date", () => {
    const status = potStatus(by("personal-care"), p, data({ "f-skin": 30000 }), "2027-02-10");
    // 31 Jan + 3 months clamps to 30 April.
    expect(status.nextDue).toBe("2027-04-30");
    expect(status.targetMinor).toBe(45000);
    // No profile: paydays on 1 March and 1 April.
    expect(status).toMatchObject({ balanceMinor: 30000, onTrack: true, shortMinor: 0 });
  });
  it("keeps the day of the month after a short month", () => {
    const status = potStatus(by("personal-care"), p, data(), "2027-05-01");
    expect(status.nextDue).toBe("2027-07-31");
  });
  it("says how much a goal will be short", () => {
    const status = potStatus(by("personal-care"), p, data(), "2027-04-02");
    expect(status).toMatchObject({
      nextDue: "2027-04-30",
      balanceMinor: 0,
      onTrack: false,
      shortMinor: 45000,
    });
  });
  it("counts paydays on the profile's day, on or before the due date", () => {
    const d = data();
    d.profile = { payday: 31 } as FinanceData["profile"];
    // 28 February, 31 March and 30 April all count.
    expect(potStatus(by("personal-care"), p, d, "2027-02-10").onTrack).toBe(true);
    expect(potStatus(by("personal-care"), p, d, "2027-02-10").shortMinor).toBe(0);
  });
  it("uses the rent fund's date and target for rent", () => {
    const status = potStatus(by("rent"), p, data({ "f-rent": 500000 }), "2027-02-01");
    // 1 February to 1 July is six paydays.
    expect(status).toEqual({
      balanceMinor: 500000,
      nextDue: "2027-07-01",
      targetMinor: 1200000,
      onTrack: false,
      shortMinor: 100000,
    });
  });
  it("has no balance without a fund and is on track without a target", () => {
    expect(potStatus(by("light"), p, data(), "2027-02-01")).toEqual({
      balanceMinor: null,
      nextDue: null,
      targetMinor: 0,
      onTrack: true,
      shortMinor: 0,
    });
  });
  it("stops counting a one-off pot short once its date has passed", () => {
    const once = pot("laptop", "goal", 10000, { targetMinor: 500000, dueDate: "2027-03-15" });
    expect(potStatus(once, p, data(), "2027-03-01")).toMatchObject({
      onTrack: false,
      shortMinor: 490000,
    });
    expect(potStatus(once, p, data(), "2027-03-16")).toMatchObject({
      nextDue: "2027-03-15",
      onTrack: true,
      shortMinor: 0,
    });
  });
  it("is not short when a target has no date", () => {
    expect(potStatus(by("emergency"), p, data(), "2027-02-01")).toMatchObject({
      targetMinor: 250000,
      nextDue: null,
      onTrack: true,
      shortMinor: 0,
    });
  });
});

describe("effectivePots", () => {
  it("sends a full emergency pot's money to the first invest pot", () => {
    const p = plan();
    const got = amounts(effectivePots(p, data({ "f-em": 250000 })));
    expect(got).toMatchObject({ emergency: 0, tbill: 150000 });
    expect(amounts(p.pots)).toMatchObject({ emergency: 50000, tbill: 100000 });
  });
  it("leaves it while the fund is below target", () => {
    expect(amounts(effectivePots(plan(), data({ "f-em": 249999 }))).emergency).toBe(50000);
  });
  it("stays in emergency with no invest pot", () => {
    const p = plan(basePots().filter((x) => x.role !== "invest"));
    expect(amounts(effectivePots(p, data({ "f-em": 250000 }))).emergency).toBe(50000);
  });
  it("never redirects with no target", () => {
    const p = plan([
      pot("emergency", "emergency", 100, { fundId: "f-em" }),
      pot("tbill", "invest", 0),
    ]);
    expect(amounts(effectivePots(p, data({ "f-em": 500 }))).emergency).toBe(100);
  });
});

describe("paydayChecklist", () => {
  const ids = (items: { potId: string }[]) => items.map((i) => i.potId);
  it("groups what to move, withdraw and leave", () => {
    const got = paydayChecklist(plan(), data());
    expect(ids(got.move)).toEqual(["rent", "personal-care", "tbill", "emergency"]);
    expect(ids(got.withdraw)).toEqual(["transport", "market"]);
    expect(ids(got.leave)).toEqual(["light", "me"]);
    expect(got.move[0]).toEqual({
      potId: "rent",
      name: "rent",
      location: "achieve",
      amountMinor: 100000,
      fundId: "f-rent",
    });
  });
  it("follows the redirect and skips zero amounts", () => {
    const got = paydayChecklist(plan(), data({ "f-em": 250000 }));
    expect(ids(got.move)).toEqual(["rent", "personal-care", "tbill"]);
    expect(got.move[2].amountMinor).toBe(150000);
  });
  it("takes payday's amounts when given, skipping pots it leaves out or zeroes", () => {
    const amounts = new Map([
      ["rent", 80000],
      ["market", 0],
      ["transport", 25000],
      ["light", 20000],
      ["me", 31000],
      ["emergency", 50000],
    ]);
    const got = paydayChecklist(plan(), data(), amounts);
    expect(ids(got.move)).toEqual(["rent", "emergency"]);
    expect(got.move[0].amountMinor).toBe(80000);
    expect(ids(got.withdraw)).toEqual(["transport"]);
    expect(got.withdraw[0].amountMinor).toBe(25000);
    expect(ids(got.leave)).toEqual(["light", "me"]);
  });
});

describe("raisePreview", () => {
  const p = plan();

  it("splits a 300.00 rise into 150 savings, 90 living and 60 personal", () => {
    const got = raisePreview(p, data(), 430000, 0);
    // Living is 90.00 over 200.00, 300.00 and 600.00 of bills, transport and upkeep.
    expect(amounts(got.pots)).toMatchObject({
      rent: 100000,
      emergency: 65000,
      light: 21636,
      transport: 32454,
      market: 64910,
      me: 31000,
      tbill: 100000,
    });
    expect(got.pots.reduce((a, x) => a + x.monthlyMinor, 0)).toBe(430000);
    expect(got.gapMinor).toBe(0);
    expect(got.steps).toContainEqual({
      label: "emergency",
      amountMinor: 15000,
      potId: "emergency",
    });
    expect(got.steps).toContainEqual({ label: "me", amountMinor: 6000, potId: "me" });
    expect(amounts(p.pots).emergency).toBe(50000);
  });
  it("takes the monthly rent rise first and gives odd pesewas to savings", () => {
    const got = raisePreview(p, data(), 410001, 6001);
    expect(got.steps[0]).toEqual({ label: "rent", amountMinor: 500, potId: "rent" });
    // 9501 left: 2850 living, 1900 personal, 4751 savings.
    expect(amounts(got.pots)).toMatchObject({ rent: 100500, emergency: 54751, me: 26900 });
    expect(got.pots.reduce((a, x) => a + x.monthlyMinor, 0)).toBe(410001);
  });
  it("saves into investing once the emergency fund is full", () => {
    const got = raisePreview(p, data({ "f-em": 250000 }), 430000, 0);
    expect(amounts(got.pots)).toMatchObject({ emergency: 50000, tbill: 115000 });
  });
  it("adds a For you pot when there is none", () => {
    const without = plan(basePots().filter((x) => x.role !== "personal"));
    const got = raisePreview(without, data(), without.salaryMinor + 10000, 0);
    expect(got.pots[got.pots.length - 1]).toEqual(
      pot("for-you", "personal", 2000, { name: "For you" }),
    );
  });
  it("cuts nothing for a lower salary and shows the gap", () => {
    const got = raisePreview(p, data(), 390000, 0);
    expect(got.pots).toEqual(p.pots);
    expect(got.steps).toEqual([]);
    expect(got.gapMinor).toBe(10000);
  });
  it("treats a negative or non-numeric salary or rent rise as nothing", () => {
    for (const bad of [-5000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const got = raisePreview(p, data(), bad, 0);
      expect(got.pots).toEqual(p.pots);
      expect(got.steps).toEqual([]);
      expect(got.gapMinor).toBe(p.salaryMinor);
    }
    const got = raisePreview(p, data(), 430000, Number.NaN);
    expect(got.pots.reduce((a, x) => a + x.monthlyMinor, 0)).toBe(430000);
    expect(amounts(got.pots).rent).toBe(100000);
  });
  it("shows a gap when the rent rise is more than the raise", () => {
    const got = raisePreview(p, data(), 401000, 24000);
    expect(amounts(got.pots).rent).toBe(102000);
    expect(got.gapMinor).toBe(1000);
  });
});

describe("gigSplit", () => {
  const short = () => data({ "f-em": 150000 }); // 1,000.00 short of 2,500.00

  it("fills emergency, then invests, then halves the rest", () => {
    expect(gigSplit(plan(), short(), 800000)).toEqual({
      emergencyMinor: 100000,
      investMinor: 350000,
      rentMinor: 175000,
      personalMinor: 175000,
      emergencyFundId: "f-em",
      investFundId: "f-inv",
      rentFundId: "f-rent",
    });
  });
  it("floors the invest share and gives the odd pesewa to rent", () => {
    const got = gigSplit(plan(), data({ "f-em": 250000 }), 5);
    expect(got).toMatchObject({ emergencyMinor: 0, investMinor: 2, rentMinor: 2 });
    expect(got.personalMinor).toBe(1);
  });
  it("sends a gig smaller than the gap all to emergency", () => {
    expect(gigSplit(plan(), short(), 40000)).toMatchObject({
      emergencyMinor: 40000,
      investMinor: 0,
      rentMinor: 0,
      personalMinor: 0,
    });
  });
  it("takes a higher invest share, kept between 50 and 100", () => {
    const full = data({ "f-em": 250000 });
    expect(gigSplit(plan(), full, 1000, 80).investMinor).toBe(800);
    expect(gigSplit(plan(), full, 1000, 10).investMinor).toBe(500);
    expect(gigSplit(plan(), full, 1000, 140).investMinor).toBe(1000);
  });
  it("treats a negative or non-numeric amount as nothing", () => {
    for (const bad of [-1000, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(gigSplit(plan(), short(), bad)).toMatchObject({
        emergencyMinor: 0,
        investMinor: 0,
        rentMinor: 0,
        personalMinor: 0,
      });
    }
  });
  it("uses the plan's invest share when the one given isn't a number", () => {
    const full = data({ "f-em": 250000 });
    const p = { ...plan(), gigRule: { investPct: 70 } };
    expect(gigSplit(p, full, 1000, Number.NaN).investMinor).toBe(700);
    expect(gigSplit(p, full, 1000, Number.POSITIVE_INFINITY).investMinor).toBe(700);
  });
  it("fills emergency up to the target given when the pot has none", () => {
    const pots = basePots().map((x) => (x.role === "emergency" ? { ...x, targetMinor: 0 } : x));
    // No target anywhere: nothing goes to emergency.
    expect(gigSplit(plan(pots), short(), 1000).emergencyMinor).toBe(0);
    // The months-based target the payday plan uses: 2,000.00, so 500.00 short.
    expect(gigSplit(plan(pots), short(), 80000, undefined, 200000)).toMatchObject({
      emergencyMinor: 50000,
      investMinor: 15000,
    });
    // The pot's own target wins over the one given.
    expect(gigSplit(plan(), short(), 800000, undefined, 200000).emergencyMinor).toBe(100000);
  });
  it("keeps the invested share as invest with no invest fund, and loses nothing", () => {
    const p = plan(basePots().filter((x) => x.role !== "emergency" && x.role !== "invest"));
    expect(gigSplit(p, data(), 1000)).toEqual({
      emergencyMinor: 0,
      investMinor: 500,
      rentMinor: 250,
      personalMinor: 250,
      emergencyFundId: "",
      investFundId: "",
      rentFundId: "f-rent",
    });
    expect(gigSplit(plan([]), data(), 1000)).toMatchObject({
      investMinor: 500,
      personalMinor: 500,
    });
  });
  it("invests into the profile's short-term fund when the plan has no invest pot", () => {
    const p = plan(basePots().filter((x) => x.role !== "invest" && x.role !== "emergency"));
    const d = data();
    const withFund: FinanceData = {
      ...d,
      funds: [...d.funds, { ...d.funds[0], id: "f-tbill", name: "T-bills", group: "wealth" }],
      profile: { shortTermFundId: "f-tbill" } as FinanceData["profile"],
    };
    expect(gigSplit(p, withFund, 1000)).toMatchObject({
      investFundId: "f-tbill",
      investMinor: 500,
    });
  });
});
