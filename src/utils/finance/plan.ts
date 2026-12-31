// The payday plan: how each salary is split, in the order the owner chose
// (rent top-up, bills, transport, upkeep, emergency savings, money set aside
// for goals, then the two investment pots), and whether rent is on track
// for its renewal. Pure functions over the
// ledger, worked out on every render like the rest of the Finance tab.
import type {
  Bill,
  ExpectedIncome,
  FinanceData,
  Fund,
  MoneyPlan,
  MoneyPot,
  PlanOverrides,
  Profile,
  Rate,
  Txn,
} from "@/types/finance";
import { addMonths, fundBalances, monthOf } from "./ledger";
import { activeMoneyPlan, effectivePots, gigSplit, ROLE_LINE } from "./moneyPlan";

/** Months with spending that the averages use, and the fewest that replace the starting figures. */
const AVERAGE_MONTHS = 3;
const MIN_RECORDED_MONTHS = 2;
/** How far back the averages look for months with spending. */
const LOOKBACK_MONTHS = 12;

export type PlanLineKey =
  "rent" | "bills" | "transport" | "upkeep" | "savings" | "setAside" | "shortTerm" | "longTerm";

/** One goal fund's part of the Set aside line. */
export interface SetAsidePart {
  fundId: string;
  label: string;
  amountMinor: number;
  /** What the goal asks for this payday, before any cut to fit the salary. */
  wantedMinor: number;
}

/** One monthly plan pot's part of a line. */
export interface PlanLinePot {
  potId: string;
  name: string;
  amountMinor: number;
  fundId: string;
}

export interface PlanLine {
  key: PlanLineKey;
  label: string;
  amountMinor: number;
  /** What the plan would suggest without the owner's change for the month. */
  suggestedMinor: number;
  overridden: boolean;
  /** Set when the line had to be cut to fit the salary: what it was before. */
  reducedFromMinor: number | null;
  /** The fund this line is paid into, or "" for spending or several funds. */
  fundId: string;
  /** Set aside only: each goal fund's part, soonest date first. */
  parts?: SetAsidePart[];
  /** With a monthly money plan: the pots the line is made of. */
  pots?: PlanLinePot[];
}

export interface RentStatus {
  fundId: string;
  targetMinor: number;
  renewsOn: string | null;
  balanceMinor: number;
  /** Expected money pointed at the rent fund and due by the renewal, late or not. */
  countedExpectedMinor: number;
  /** Counted expected money whose date has passed unpaid. */
  late: ExpectedIncome[];
  stillNeededMinor: number;
  paydaysLeft: number;
  /** What each payday left must add; everything still needed when none is left. */
  perPaydayMinor: number;
  /** The same if none of the late money ever arrives. */
  perPaydayWithoutLateMinor: number;
  atRisk: boolean;
  /** The rent fund has no target, no renewal date, or a renewal date already past. */
  needsSetup: boolean;
}

export interface PaydayPlan {
  salaryMinor: number;
  lines: PlanLine[];
  /** How much rent, transport and upkeep fall short of what they need. */
  shortfallMinor: number;
  rent: RentStatus | null;
  emergency: {
    targetMinor: number;
    balanceMinor: number;
    /** A month's rent, bills, transport and upkeep. */
    monthlyCostsMinor: number;
    /** The emergency funds' balance in months of those costs, to one decimal, rounded down. */
    monthsCovered: number;
  };
  /** How far this payday's rent line (changed, or cut) falls below the top-up rent needs. */
  rentLineShortMinor: number;
  /** Months of spending records behind transport and upkeep (under 2: starting figures). */
  basedOnMonths: number;
}

/** The take-home salary for a month: the latest entry starting on or before it, else 0. */
export function salaryFor(profile: Profile, month: string): number {
  let amount = 0;
  for (const s of profile.salaries) if (s.from <= month) amount = s.amountMinor;
  return amount;
}

/** The payday in a month, "YYYY-MM-DD"; a month too short for it uses its last day. */
export function paydayOn(profile: Profile, month: string): string {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(profile.payday, lastDay)).padStart(2, "0")}`;
}

/**
 * The last month whose spending is complete for a plan: the month before
 * the planned one, or before today's month if that is earlier.
 */
const averagesBefore = (month: string, today: string) =>
  month < monthOf(today) ? month : monthOf(today);

/** The month of the next payday on or after `today`. */
export function nextPaydayMonth(profile: Profile, today: string): string {
  const month = monthOf(today);
  return today <= paydayOn(profile, month) ? month : addMonths(month, 1);
}

const norm = (category: string) => category.trim().toLowerCase();

const isTransport = (t: Txn, profile: Profile) =>
  norm(t.category) === norm(profile.transportCategory);

const activeBills = (bills: Bill[] | undefined) => (bills ?? []).filter((b) => !b.archived);

/**
 * Transport and upkeep a month, averaged over the last 3 months before `month`
 * that have any expense (months with none are skipped, not counted as 0).
 * Spending in an active bill's category is the bill's, not upkeep. With fewer
 * than 2 such months, the starting figures from the profile.
 */
export function livingAverages(
  txns: Txn[],
  profile: Profile,
  month: string,
  bills: Bill[] = [],
): { transportMinor: number; upkeepMinor: number; basedOnMonths: number } {
  const earliest = addMonths(month, -LOOKBACK_MONTHS);
  const billCategories = new Set(activeBills(bills).map((b) => norm(b.category)));
  const byMonth = new Map<string, { transport: number; upkeep: number }>();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    const m = monthOf(t.date);
    if (m >= month || m < earliest) continue;
    const sums = byMonth.get(m) ?? { transport: 0, upkeep: 0 };
    if (isTransport(t, profile)) sums.transport += t.amountMinor;
    else if (!billCategories.has(norm(t.category))) sums.upkeep += t.amountMinor;
    byMonth.set(m, sums);
  }
  const recent = [...byMonth.keys()]
    .sort()
    .reverse()
    .slice(0, AVERAGE_MONTHS)
    .map((m) => byMonth.get(m)!);
  if (recent.length < MIN_RECORDED_MONTHS)
    return {
      transportMinor: profile.startTransportMinor,
      upkeepMinor: profile.startUpkeepMinor,
      basedOnMonths: recent.length,
    };
  const avg = (pick: (s: { transport: number; upkeep: number }) => number) =>
    Math.round(recent.reduce((acc, s) => acc + pick(s), 0) / recent.length);
  return {
    transportMinor: avg((s) => s.transport),
    upkeepMinor: avg((s) => s.upkeep),
    basedOnMonths: recent.length,
  };
}

/** Paydays on or after `today` and before `renewsOn`. */
function paydaysBetween(profile: Profile, today: string, renewsOn: string): number {
  let count = 0;
  for (let m = monthOf(today); m <= monthOf(renewsOn); m = addMonths(m, 1)) {
    const day = paydayOn(profile, m);
    if (day >= today && day < renewsOn) count++;
  }
  return count;
}

/** Rounded up to a whole cedi, so the top-ups never add up to less than needed. */
const ceilCedi = (minor: number) => Math.ceil(minor / 100) * 100;

const sumOf = (items: { amountMinor: number }[]) => items.reduce((a, e) => a + e.amountMinor, 0);

/**
 * What an expected entry counts as, in pesewas. A USD client payment with no
 * cedis entered yet counts at the latest kept day's rate, rounded down to the
 * pesewa, and says which rate; with no rate kept it counts nothing.
 */
export function cedisFor(
  entry: ExpectedIncome,
  rates: Rate[] | undefined,
): { amountMinor: number; convertedAt?: { rate: number; day: string } } {
  if (entry.currency !== "USD" || entry.amountMinor > 0 || !entry.foreignMinor)
    return { amountMinor: entry.amountMinor };
  const latest = rates?.length ? rates[rates.length - 1] : null;
  if (!latest) return { amountMinor: 0 };
  return {
    amountMinor: Math.floor(entry.foreignMinor * latest.usd),
    convertedAt: { rate: latest.usd, day: latest.day },
  };
}

/** A month's active bills: fixed amounts and prepaid limits. */
const billsTotal = (bills: Bill[] | undefined) => sumOf(activeBills(bills));

/** Days from one ISO date to another. */
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/**
 * What a dated goal's target (in today's cedis) will cost by its date, grown
 * by the goal's yearly inflation and rounded up to the cedi. The target as
 * it is with no rate, no date, or a date already here.
 */
export function inflatedTarget(fund: Fund, today: string): number {
  const pct = fund.inflationPct ?? 0;
  if (pct <= 0 || !fund.targetDate || fund.targetDate <= today) return fund.targetMinor;
  const years = daysBetween(today, fund.targetDate) / 365.25;
  return ceilCedi(fund.targetMinor * Math.pow(1 + pct / 100, years));
}

/**
 * What each goal fund asks of this payday: with a target and a date, what it
 * still needs of its inflated target over the paydays left before the date
 * (rounded up to a cedi); with only a monthly amount, that, but no more than
 * the target still needs. Nothing once reached, or when its date has passed
 * or comes before the next payday. Highest priority first, then soonest
 * date, then undated goals in the Funds order.
 */
function setAsideParts(
  funds: Fund[],
  balances: Map<string, number>,
  profile: Profile,
  today: string,
): SetAsidePart[] {
  const wanted = (f: Fund): number => {
    const saved = balances.get(f.id) ?? 0;
    if (f.targetMinor > 0 && f.targetDate) {
      const need = Math.max(0, inflatedTarget(f, today) - saved);
      if (f.targetDate < today || need === 0) return 0;
      const paydays = paydaysBetween(profile, today, f.targetDate);
      return paydays > 0 ? ceilCedi(need / paydays) : 0;
    }
    const need = Math.max(0, f.targetMinor - saved);
    return f.targetMinor > 0 ? Math.min(f.monthlyMinor, need) : f.monthlyMinor;
  };
  const dated = (f: Fund) => (f.targetMinor > 0 && f.targetDate ? f.targetDate : "9999-99-99");
  return (
    funds
      // A fund the plan already pays as rent or a pot isn't paid twice.
      .filter(
        (f) =>
          f.group === "goal" &&
          !f.archived &&
          ![profile.rentFundId, profile.shortTermFundId, profile.longTermFundId].includes(f.id),
      )
      .sort(
        (a, b) =>
          (a.priority ?? 2) - (b.priority ?? 2) ||
          dated(a).localeCompare(dated(b)) ||
          a.sort - b.sort ||
          a.name.localeCompare(b.name),
      )
      .map((f) => ({ fundId: f.id, label: f.name, amountMinor: wanted(f), wantedMinor: wanted(f) }))
      .filter((p) => p.amountMinor > 0)
  );
}

/** Whether rent will be covered by its renewal, and what each payday must add. Null without a rent fund. */
export function rentStatus(data: FinanceData, profile: Profile, today: string): RentStatus | null {
  const fund = data.funds.find((f) => f.id === profile.rentFundId);
  // An archived fund takes no deposits, so it can't be the rent fund any more.
  if (!profile.rentFundId || !fund || fund.archived) return null;
  const balanceMinor = fundBalances(data.txns).get(fund.id) ?? 0;
  const renewsOn = fund.targetDate || null;
  const base = {
    fundId: fund.id,
    targetMinor: fund.targetMinor,
    renewsOn,
    balanceMinor,
  };
  if (!renewsOn || fund.targetMinor <= 0 || renewsOn < today)
    return {
      ...base,
      countedExpectedMinor: 0,
      late: [],
      stillNeededMinor: Math.max(0, fund.targetMinor - balanceMinor),
      paydaysLeft: 0,
      perPaydayMinor: 0,
      perPaydayWithoutLateMinor: 0,
      atRisk: false,
      needsSetup: true,
    };

  // USD payments still waiting for their cedis count at the day's rate.
  const priced = data.expected.map((e) => ({
    ...e,
    amountMinor: cedisFor(e, data.rates).amountMinor,
  }));
  const counted = priced.filter(
    (e) =>
      e.status === "expected" &&
      // A USD payment with neither cedis nor a kept rate counts nothing yet.
      e.amountMinor > 0 &&
      e.depositFundId === fund.id &&
      // A stage paid on the site before it fell due has only its paid date.
      (e.expectedDate || e.sitePaidOn || "") !== "" &&
      (e.expectedDate || e.sitePaidOn || "") <= renewsOn,
  );
  // Paid on the site and waiting for her to confirm it arrived: not late.
  const late = counted.filter((e) => e.expectedDate < today && !e.sitePaidOn);
  const countedExpectedMinor = sumOf(counted);
  const stillNeededMinor = Math.max(0, fund.targetMinor - balanceMinor - countedExpectedMinor);
  const withoutLate = Math.max(
    0,
    fund.targetMinor - balanceMinor - (countedExpectedMinor - sumOf(late)),
  );
  const paydaysLeft = paydaysBetween(profile, today, renewsOn);
  const perPayday = (need: number) => (paydaysLeft > 0 ? ceilCedi(need / paydaysLeft) : need);
  const perPaydayMinor = perPayday(stillNeededMinor);

  // Judged on the payday the plan is for, as the split beside it is.
  const month = nextPaydayMonth(profile, today);
  const living = livingAverages(data.txns, profile, averagesBefore(month, today), data.bills);
  const room =
    salaryFor(profile, month) - billsTotal(data.bills) - living.transportMinor - living.upkeepMinor;
  // Only money rent still needs can put it at risk: late money that rent no
  // longer depends on, or a full fund on a small salary, doesn't.
  const atRisk =
    (late.length > 0 && withoutLate > 0) ||
    (stillNeededMinor > 0 && (paydaysLeft === 0 || perPaydayMinor > room));

  return {
    ...base,
    countedExpectedMinor,
    late,
    stillNeededMinor,
    paydaysLeft,
    perPaydayMinor,
    perPaydayWithoutLateMinor: perPayday(withoutLate),
    atRisk,
    needsSetup: false,
  };
}

/**
 * The split of the salary for `month`'s payday. Lines the owner changed for
 * the month start from her amount; investing gets whatever is left. When the
 * salary doesn't cover the lines, savings, then upkeep, then transport shrink
 * (changed or not, marked with `reducedFromMinor`), and rent never does: what
 * rent, transport and upkeep lack is the shortfall. In a month a monthly
 * money plan covers, the salary and lines come from its pots instead.
 */
export function paydayPlan(
  data: FinanceData,
  profile: Profile,
  month: string,
  today: string,
): PaydayPlan {
  const salaryMinor = salaryFor(profile, month);
  const rent = rentStatus(data, profile, today);
  const living = livingAverages(data.txns, profile, averagesBefore(month, today), data.bills);
  const overrides = data.plans.find((p) => p.month === month)?.overrides ?? {};
  const balances = fundBalances(data.txns);
  const bills = billsTotal(data.bills);

  const emergencyFunds = data.funds.filter((f) => f.group === "emergency" && !f.archived);
  const rentFund = data.funds.find((f) => f.id === profile.rentFundId);
  const monthlyCostsMinor =
    Math.round((rentFund?.targetMinor ?? 0) / 12) +
    bills +
    living.transportMinor +
    living.upkeepMinor;
  const emergencyBalance = emergencyFunds.reduce((acc, f) => acc + (balances.get(f.id) ?? 0), 0);
  const moneyPlan = activeMoneyPlan(data.moneyPlans ?? [], month);
  const emergencyPotTarget =
    moneyPlan?.pots.find((p) => p.role === "emergency" && p.targetMinor > 0)?.targetMinor ?? 0;
  const emergency = {
    targetMinor: emergencyPotTarget || profile.emergencyMonths * monthlyCostsMinor,
    balanceMinor: emergencyBalance,
    monthlyCostsMinor,
    monthsCovered:
      monthlyCostsMinor > 0 ? Math.floor((emergencyBalance * 10) / monthlyCostsMinor) / 10 : 0,
  };

  const line = (
    key: PlanLineKey,
    label: string,
    suggestedMinor: number,
    fundId: string,
    override?: number,
  ): PlanLine => ({
    key,
    label,
    suggestedMinor,
    amountMinor: override ?? suggestedMinor,
    overridden: override !== undefined,
    reducedFromMinor: null,
    fundId,
  });

  if (moneyPlan) {
    // A line with no pots pays into the profile's fund for it, as before the plan.
    const profileFund = {
      rent: profile.rentFundId,
      savings: emergencyFunds.length === 1 ? emergencyFunds[0].id : "",
      shortTerm: profile.shortTermFundId,
    };
    const lines = potLines(moneyPlan, data, overrides, profileFund, line);
    lines.push(line("longTerm", "Long-term", 0, profile.longTermFundId));
    const shortfallMinor = fitToSalary(lines, moneyPlan.salaryMinor);
    // Judged on the plan's rent pot: late money rent still counts on, or no
    // payday left to pay what it needs. A pot below need is added in finish.
    const planRent =
      rent && !rent.needsSetup
        ? {
            ...rent,
            atRisk:
              (rent.late.length > 0 && rent.perPaydayWithoutLateMinor > 0) ||
              (rent.paydaysLeft === 0 && rent.stillNeededMinor > 0),
          }
        : rent;
    return finish(
      moneyPlan.salaryMinor,
      lines,
      shortfallMinor,
      planRent,
      emergency,
      living.basedOnMonths,
    );
  }

  const fixed: PlanLine[] = [];
  // Only a payday before the renewal can pay toward it; after the last one,
  // the rent card says what is needed now instead.
  if (rent && !rent.needsSetup && rent.paydaysLeft > 0)
    fixed.push(line("rent", "Rent top-up", rent.perPaydayMinor, rent.fundId, overrides.rentMinor));
  if (bills > 0) fixed.push(line("bills", "Bills and utilities", bills, ""));
  fixed.push(line("transport", "Transport", living.transportMinor, "", overrides.transportMinor));
  fixed.push(line("upkeep", "Upkeep", living.upkeepMinor, "", overrides.upkeepMinor));
  const savingsSuggested = Math.min(
    Math.round((salaryMinor * profile.savingsSharePct) / 100),
    Math.max(0, emergency.targetMinor - emergency.balanceMinor),
  );
  fixed.push(
    line(
      "savings",
      "Savings",
      savingsSuggested,
      emergencyFunds.length === 1 ? emergencyFunds[0].id : "",
      overrides.savingsMinor,
    ),
  );
  const parts = setAsideParts(data.funds, balances, profile, today);
  if (parts.length > 0) fixed.push({ ...line("setAside", "Set aside", sumOf(parts), ""), parts });

  // Shrink from the end until the lines fit the salary; rent and bills are never cut.
  const wanted = new Map(fixed.map((l) => [l.key, l.amountMinor]));
  let deficit = sumOf(fixed) - salaryMinor;
  for (const key of ["setAside", "savings", "upkeep", "transport"] as const) {
    if (deficit <= 0) break;
    const l = fixed.find((x) => x.key === key);
    if (!l) continue;
    const cut = Math.min(l.amountMinor, deficit);
    if (cut > 0) l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
    // The last goal (lowest priority, then latest date) gives way first.
    let left = cut;
    for (const part of [...(l.parts ?? [])].reverse()) {
      const take = Math.min(part.amountMinor, left);
      part.amountMinor -= take;
      left -= take;
    }
  }
  // Savings and setting aside aren't needs, so cutting them is no shortfall.
  const shortfallMinor =
    Math.max(0, deficit) +
    fixed
      .filter((l) => l.key !== "savings" && l.key !== "setAside")
      .reduce((acc, l) => acc + (wanted.get(l.key)! - l.amountMinor), 0);

  const invest = Math.max(0, salaryMinor - sumOf(fixed));
  const shortTerm = Math.round((invest * profile.shortTermSharePct) / 100);
  const lines = [
    ...fixed,
    line("shortTerm", "Short-term", shortTerm, profile.shortTermFundId),
    line("longTerm", "Long-term", invest - shortTerm, profile.longTermFundId),
  ];

  return finish(salaryMinor, lines, shortfallMinor, rent, emergency, living.basedOnMonths);
}

/** The plan with its rent warning: a rent line below what rent needs puts it at risk. */
function finish(
  salaryMinor: number,
  lines: PlanLine[],
  shortfallMinor: number,
  rent: RentStatus | null,
  emergency: PaydayPlan["emergency"],
  basedOnMonths: number,
): PaydayPlan {
  const rentLine = lines.find((l) => l.key === "rent");
  const rentLineShortMinor =
    rent && rentLine ? Math.max(0, rent.perPaydayMinor - rentLine.amountMinor) : 0;

  return {
    salaryMinor,
    lines,
    shortfallMinor,
    rent: rent && rentLineShortMinor > 0 ? { ...rent, atRisk: true } : rent,
    rentLineShortMinor,
    emergency,
    basedOnMonths,
  };
}

/** A monthly plan's lines, in this order, and what each is called. */
const POT_LINES: [PlanLineKey, string][] = [
  ["rent", "Rent"],
  ["bills", "Bills and utilities"],
  ["transport", "Transport"],
  ["upkeep", "Upkeep"],
  ["savings", "Savings"],
  ["setAside", "Set aside"],
  ["shortTerm", "Investing"],
];

/** The month's changes a monthly plan still takes. */
const OVERRIDE_OF: Partial<Record<PlanLineKey, keyof PlanOverrides>> = {
  rent: "rentMinor",
  transport: "transportMinor",
  upkeep: "upkeepMinor",
  savings: "savingsMinor",
};

/**
 * A monthly plan's pots as payday lines, grouped by role. The pots already
 * add up to the salary, so nothing is cut. A line whose pots come to nothing
 * is left out, but investing is always there. Bills come from the bills pots
 * only: the bill records are for reminders, not added again. A line with no
 * pots (a change for the month, or investing) pays into `profileFund`'s fund.
 */
function potLines(
  moneyPlan: MoneyPlan,
  data: FinanceData,
  overrides: PlanOverrides,
  profileFund: Partial<Record<PlanLineKey, string>>,
  line: (
    key: PlanLineKey,
    label: string,
    suggestedMinor: number,
    fundId: string,
    override?: number,
  ) => PlanLine,
): PlanLine[] {
  const pots = effectivePots(moneyPlan, data);
  const lines: PlanLine[] = [];
  for (const [key, label] of POT_LINES) {
    const mine = pots.filter((p) => ROLE_LINE[p.role] === key);
    const field = OVERRIDE_OF[key];
    const override = field ? overrides[field] : undefined;
    const total = mine.reduce((acc, p) => acc + p.monthlyMinor, 0);
    if (total <= 0 && override === undefined && key !== "shortTerm") continue;
    const l: PlanLine = {
      ...line(
        key,
        label,
        total,
        mine.length > 0 ? sharedFund(mine) : (profileFund[key] ?? ""),
        override,
      ),
      pots: mine.map((p) => ({
        potId: p.id,
        name: p.name,
        amountMinor: p.monthlyMinor,
        fundId: p.fundId,
      })),
    };
    spreadOverPots(l);
    if (key === "setAside")
      l.parts = goalParts(l.pots!, new Map(mine.map((p) => [p.id, p.monthlyMinor])));
    lines.push(l);
  }
  return lines;
}

/** A goal pot with a fund as a Set aside part; `wanted` is its amount before any cut. */
const goalParts = (pots: PlanLinePot[], wanted: Map<string, number>): SetAsidePart[] =>
  pots
    .filter((p) => p.fundId && (wanted.get(p.potId) ?? 0) > 0)
    .map((p) => ({
      fundId: p.fundId,
      label: p.name,
      amountMinor: p.amountMinor,
      wantedMinor: wanted.get(p.potId) ?? 0,
    }));

/**
 * Shares a line's amount among its pots in proportion to what they hold
 * (rounded down, the odd pesewas to the largest; all to the first when they
 * hold nothing), so each pot's fund still gets its part.
 */
function spreadOverPots(l: PlanLine) {
  const pots = l.pots ?? [];
  const held = pots.reduce((acc, p) => acc + p.amountMinor, 0);
  if (pots.length === 0 || held === l.amountMinor) return;
  const shares = pots.map((p) =>
    held > 0 ? Math.floor((l.amountMinor * p.amountMinor) / held) : 0,
  );
  const largest = pots.reduce(
    (best, p, i) => (p.amountMinor > pots[best].amountMinor ? i : best),
    0,
  );
  shares[largest] += l.amountMinor - shares.reduce((a, b) => a + b, 0);
  pots.forEach((p, i) => (p.amountMinor = shares[i]));
}

/**
 * Makes a monthly plan's lines add up to the salary after the month's
 * changes. What a lowered line frees goes to investing. What a raised line
 * needs comes from investing, then Set aside (the last goal first), then
 * Savings; what they can't cover is the shortfall.
 */
function fitToSalary(lines: PlanLine[], salaryMinor: number): number {
  const invest = lines.find((l) => l.key === "shortTerm")!;
  let deficit = sumOf(lines) - salaryMinor;
  if (deficit < 0) {
    invest.amountMinor -= deficit;
    spreadOverPots(invest);
    return 0;
  }
  for (const key of ["shortTerm", "setAside", "savings"] as const) {
    if (deficit <= 0) break;
    const l = lines.find((x) => x.key === key);
    if (!l) continue;
    const cut = Math.min(l.amountMinor, deficit);
    if (cut <= 0) continue;
    l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
    if (key !== "setAside") {
      spreadOverPots(l);
      continue;
    }
    const wanted = new Map((l.pots ?? []).map((p) => [p.potId, p.amountMinor]));
    let left = cut;
    for (const p of [...(l.pots ?? [])].reverse()) {
      const take = Math.min(p.amountMinor, left);
      p.amountMinor -= take;
      left -= take;
    }
    l.parts = goalParts(l.pots ?? [], wanted);
  }
  return Math.max(0, deficit);
}

/** The fund all the pots go into, or "" when they don't share one. */
const sharedFund = (pots: MoneyPot[]) =>
  pots.length > 0 && pots.every((p) => p.fundId === pots[0].fundId) ? pots[0].fundId : "";

export interface SplitLine {
  fundId: string;
  label: string;
  amountMinor: number;
}

/** The client money share to the Emergency fund when the profile has none. */
export const DEFAULT_CLIENT_EMERGENCY_SHARE_PCT = 50;

/**
 * A suggested split for client money that wasn't pointed at a fund: rent
 * first, up to what it still needs by its renewal; then the profile's share
 * of the rest to the Emergency fund, no more than it lacks of its target;
 * then each goal up to what it asks of a payday, highest priority first;
 * then the rest to investing by the short-term share (the odd pesewa to
 * long-term). On a monthly money plan, the plan's gig rule instead:
 * emergency to its target, then investing, then rent. A pot with no fund
 * (or an archived one) is left out, so its
 * part stays as cash; two pots on one fund make one line; and
 * lines of 0 are dropped.
 */
export function suggestClientSplit(
  data: FinanceData,
  profile: Profile,
  amountMinor: number,
  today: string,
): SplitLine[] {
  const month = nextPaydayMonth(profile, today);
  const lines: SplitLine[] = [];
  // An archived or missing fund can't take money, so its part stays as cash;
  // two pots on the same fund make one line.
  const add = (fundId: string, minor: number) => {
    const fund = data.funds.find((f) => f.id === fundId && !f.archived);
    if (!fund || minor <= 0) return;
    const same = lines.find((l) => l.fundId === fundId);
    if (same) same.amountMinor += minor;
    else lines.push({ fundId, label: fund.name, amountMinor: minor });
  };

  // On a monthly money plan, client money follows its gig rule.
  const moneyPlan = activeMoneyPlan(data.moneyPlans ?? [], month);
  if (moneyPlan) {
    // An emergency pot with no target fills to the payday plan's.
    const { emergency } = paydayPlan(data, profile, month, today);
    const gig = gigSplit(moneyPlan, data, amountMinor, undefined, emergency.targetMinor);
    add(gig.emergencyFundId, gig.emergencyMinor);
    add(gig.investFundId, gig.investMinor);
    add(gig.rentFundId, gig.rentMinor);
    return lines;
  }

  const plan = paydayPlan(data, profile, month, today);
  const rent = plan.rent;
  const toRent = rent && !rent.needsSetup ? Math.min(amountMinor, rent.stillNeededMinor) : 0;
  add(rent?.fundId ?? "", toRent);
  let rest = amountMinor - toRent;

  const emergencyFunds = data.funds.filter((f) => f.group === "emergency" && !f.archived);
  if (emergencyFunds.length === 1) {
    const share = profile.clientEmergencySharePct ?? DEFAULT_CLIENT_EMERGENCY_SHARE_PCT;
    const gap = Math.max(0, plan.emergency.targetMinor - plan.emergency.balanceMinor);
    const toEmergency = Math.min(Math.floor((rest * share) / 100), gap);
    add(emergencyFunds[0].id, toEmergency);
    rest -= toEmergency;
  }

  // Then each goal, in the plan's order, up to one payday's worth of it.
  for (const part of plan.lines.find((l) => l.key === "setAside")?.parts ?? []) {
    const toGoal = Math.min(rest, part.wantedMinor);
    add(part.fundId, toGoal);
    rest -= toGoal;
  }

  const shortTerm = Math.floor((rest * profile.shortTermSharePct) / 100);
  add(profile.shortTermFundId, shortTerm);
  add(profile.longTermFundId, rest - shortTerm);
  return lines;
}
