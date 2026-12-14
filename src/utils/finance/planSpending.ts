// The payday plan as the month's budget: Plan and Budget are one. Spending
// is measured against the split's bills, transport and upkeep lines, and
// saving into wealth against what the split puts into the wealth pots.
import type { FinanceData, Profile, Txn } from "@/types/finance";
import { addMonths, categoryKey, idsOf, monthOf, netSavedInto } from "./ledger";
import { paydayPlan, type PaydayPlan } from "./plan";

export interface PlanSpending {
  bills: { label: string; category: string; plannedMinor: number; spentMinor: number }[];
  transport: { category: string; plannedMinor: number; spentMinor: number };
  upkeep: {
    plannedMinor: number;
    spentMinor: number;
    /** Every other spending category, biggest first. */
    categories: { category: string; spentMinor: number }[];
  };
  plannedMinor: number;
  spentMinor: number;
}

const lineAmount = (plan: PaydayPlan, key: string) =>
  plan.lines.find((l) => l.key === key)?.amountMinor ?? 0;

const expensesIn = (txns: Txn[], month: string) =>
  txns.filter((t) => t.type === "expense" && monthOf(t.date) === month);

/** The category an expense counts under; one without a category is "Other". */
const categoryOf = (t: Txn) => t.category.trim() || "Other";

/** Spending in a month against that month's payday plan; null without a plan. */
export function planSpending(
  data: FinanceData,
  profile: Profile | null,
  month: string,
  today: string,
): PlanSpending | null {
  if (!profile) return null;
  const plan = paydayPlan(data, profile, month, today);
  const spent = new Map<string, number>();
  const firstSpelling = new Map<string, string>();
  for (const t of expensesIn(data.txns, month)) {
    const key = categoryKey(categoryOf(t));
    spent.set(key, (spent.get(key) ?? 0) + t.amountMinor);
    if (!firstSpelling.has(key)) firstSpelling.set(key, categoryOf(t));
  }
  const spentOn = (category: string) => spent.get(categoryKey(category)) ?? 0;

  const activeBills = (data.bills ?? []).filter((b) => !b.archived);
  const bills = activeBills.map((b) => ({
    label: b.name,
    category: b.category,
    plannedMinor: b.amountMinor,
    spentMinor: spentOn(b.category),
  }));
  const transport = {
    category: profile.transportCategory,
    plannedMinor: lineAmount(plan, "transport"),
    spentMinor: spentOn(profile.transportCategory),
  };
  const taken = new Set([
    categoryKey(profile.transportCategory),
    ...activeBills.map((b) => categoryKey(b.category)),
  ]);
  const categories = [...spent.entries()]
    .filter(([key]) => !taken.has(key))
    .map(([key, spentMinor]) => ({ category: firstSpelling.get(key)!, spentMinor }))
    .sort((a, b) => b.spentMinor - a.spentMinor || a.category.localeCompare(b.category));
  const upkeep = {
    plannedMinor: lineAmount(plan, "upkeep"),
    spentMinor: categories.reduce((acc, c) => acc + c.spentMinor, 0),
    categories,
  };
  const billsPlanned = lineAmount(plan, "bills");
  return {
    bills,
    transport,
    upkeep,
    plannedMinor: billsPlanned + transport.plannedMinor + upkeep.plannedMinor,
    spentMinor:
      bills.reduce((acc, b) => acc + b.spentMinor, 0) + transport.spentMinor + upkeep.spentMinor,
  };
}

/** What the month's plan allows for living: bills, transport and upkeep. */
export function plannedLiving(
  data: FinanceData,
  profile: Profile,
  month: string,
  today: string,
): number {
  const plan = paydayPlan(data, profile, month, today);
  return ["bills", "transport", "upkeep"].reduce((acc, key) => acc + lineAmount(plan, key), 0);
}

/** What the month's plan puts into wealth funds. */
export function plannedWealth(
  data: FinanceData,
  profile: Profile,
  month: string,
  today: string,
): number {
  const wealth = idsOf(data.funds, "wealth");
  const plan = paydayPlan(data, profile, month, today);
  let total = 0;
  for (const l of plan.lines) {
    if (l.key === "setAside")
      for (const p of l.parts ?? []) total += wealth.has(p.fundId) ? p.amountMinor : 0;
    else if (wealth.has(l.fundId)) total += l.amountMinor;
  }
  return total;
}

/** How far back the streak looks. */
const STREAK_MONTHS = 24;

/**
 * Consecutive months, counting back from `month`, in which saving into the
 * wealth funds met the plan. The current month counts only once it is met,
 * so the streak never drops just because the month isn't over.
 */
export function planStreak(
  data: FinanceData,
  profile: Profile,
  month: string,
  today: string,
): number {
  const wealth = idsOf(data.funds, "wealth");
  const met = (m: string) => {
    const planned = plannedWealth(data, profile, m, today);
    return planned > 0 && netSavedInto(data.txns, wealth, m) >= planned;
  };
  let streak = 0;
  let m = met(month) ? month : addMonths(month, -1);
  const earliest = data.txns.reduce(
    (min, t) => (monthOf(t.date) < min ? monthOf(t.date) : min),
    month,
  );
  while (m >= earliest && streak < STREAK_MONTHS && met(m)) {
    streak += 1;
    m = addMonths(m, -1);
  }
  return streak;
}
