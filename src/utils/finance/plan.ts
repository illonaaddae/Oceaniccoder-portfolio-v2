// The payday plan: how each salary is split, in the order the owner chose
// (rent top-up, transport, upkeep, savings, then the two investment pots),
// and whether rent is on track for its renewal. Pure functions over the
// ledger, worked out on every render like the rest of the Finance tab.
import type { ExpectedIncome, FinanceData, Profile, Rate, Txn } from "@/types/finance";
import { addMonths, fundBalances, monthOf } from "./ledger";

/** Months with spending that the averages use, and the fewest that replace the starting figures. */
const AVERAGE_MONTHS = 3;
const MIN_RECORDED_MONTHS = 2;
/** How far back the averages look for months with spending. */
const LOOKBACK_MONTHS = 12;

export type PlanLineKey = "rent" | "transport" | "upkeep" | "savings" | "shortTerm" | "longTerm";

export interface PlanLine {
  key: PlanLineKey;
  label: string;
  amountMinor: number;
  /** What the plan would suggest without the owner's change for the month. */
  suggestedMinor: number;
  overridden: boolean;
  /** Set when the line had to be cut to fit the salary: what it was before. */
  reducedFromMinor: number | null;
  /** The fund this line is paid into, or "" for spending. */
  fundId: string;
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
  emergency: { targetMinor: number; balanceMinor: number };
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

const isTransport = (t: Txn, profile: Profile) =>
  t.category.trim().toLowerCase() === profile.transportCategory.trim().toLowerCase();

/**
 * Transport and upkeep a month, averaged over the last 3 months before `month`
 * that have any expense (months with none are skipped, not counted as 0).
 * With fewer than 2 such months, the starting figures from the profile.
 */
export function livingAverages(
  txns: Txn[],
  profile: Profile,
  month: string,
): { transportMinor: number; upkeepMinor: number; basedOnMonths: number } {
  const earliest = addMonths(month, -LOOKBACK_MONTHS);
  const byMonth = new Map<string, { transport: number; upkeep: number }>();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    const m = monthOf(t.date);
    if (m >= month || m < earliest) continue;
    const sums = byMonth.get(m) ?? { transport: 0, upkeep: 0 };
    if (isTransport(t, profile)) sums.transport += t.amountMinor;
    else sums.upkeep += t.amountMinor;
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
  const living = livingAverages(data.txns, profile, averagesBefore(month, today));
  const room = salaryFor(profile, month) - living.transportMinor - living.upkeepMinor;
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
 * rent, transport and upkeep lack is the shortfall.
 */
export function paydayPlan(
  data: FinanceData,
  profile: Profile,
  month: string,
  today: string,
): PaydayPlan {
  const salaryMinor = salaryFor(profile, month);
  const rent = rentStatus(data, profile, today);
  const living = livingAverages(data.txns, profile, averagesBefore(month, today));
  const overrides = data.plans.find((p) => p.month === month)?.overrides ?? {};
  const balances = fundBalances(data.txns);

  const emergencyFunds = data.funds.filter((f) => f.group === "emergency" && !f.archived);
  const rentFund = data.funds.find((f) => f.id === profile.rentFundId);
  const monthlyLiving =
    Math.round((rentFund?.targetMinor ?? 0) / 12) + living.transportMinor + living.upkeepMinor;
  const emergency = {
    targetMinor: profile.emergencyMonths * monthlyLiving,
    balanceMinor: emergencyFunds.reduce((acc, f) => acc + (balances.get(f.id) ?? 0), 0),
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

  const fixed: PlanLine[] = [];
  // Only a payday before the renewal can pay toward it; after the last one,
  // the rent card says what is needed now instead.
  if (rent && !rent.needsSetup && rent.paydaysLeft > 0)
    fixed.push(line("rent", "Rent top-up", rent.perPaydayMinor, rent.fundId, overrides.rentMinor));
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

  // Shrink from the end until the lines fit the salary; rent is never cut.
  const wanted = new Map(fixed.map((l) => [l.key, l.amountMinor]));
  let deficit = sumOf(fixed) - salaryMinor;
  for (const key of ["savings", "upkeep", "transport"] as const) {
    if (deficit <= 0) break;
    const l = fixed.find((x) => x.key === key)!;
    const cut = Math.min(l.amountMinor, deficit);
    if (cut > 0) l.reducedFromMinor = l.amountMinor;
    l.amountMinor -= cut;
    deficit -= cut;
  }
  const shortfallMinor =
    Math.max(0, deficit) +
    fixed
      .filter((l) => l.key !== "savings")
      .reduce((acc, l) => acc + (wanted.get(l.key)! - l.amountMinor), 0);

  const invest = Math.max(0, salaryMinor - sumOf(fixed));
  const shortTerm = Math.round((invest * profile.shortTermSharePct) / 100);
  const lines = [
    ...fixed,
    line("shortTerm", "Short-term", shortTerm, profile.shortTermFundId),
    line("longTerm", "Long-term", invest - shortTerm, profile.longTermFundId),
  ];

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
    basedOnMonths: living.basedOnMonths,
  };
}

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
 * then the rest to investing by the short-term share (the odd pesewa to
 * long-term). A pot with no fund (or an archived one) is left out, so its
 * part stays as cash; two pots on one fund make one line; and
 * lines of 0 are dropped.
 */
export function suggestClientSplit(
  data: FinanceData,
  profile: Profile,
  amountMinor: number,
  today: string,
): SplitLine[] {
  const plan = paydayPlan(data, profile, nextPaydayMonth(profile, today), today);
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

  const shortTerm = Math.floor((rest * profile.shortTermSharePct) / 100);
  add(profile.shortTermFundId, shortTerm);
  add(profile.longTermFundId, rest - shortTerm);
  return lines;
}
