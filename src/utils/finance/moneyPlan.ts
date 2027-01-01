// The monthly money plan: fixed pots that add up to the salary. Pure functions
// over the plan and the ledger; all amounts are whole pesewas.
import type { FinanceData, MoneyPlan, MoneyPot, PotLocation, PotRole } from "@/types/finance";
// Types only: plan.ts imports this file, so a value import would be a cycle.
import type { PlanLineKey } from "./plan";
import { addMonths, fundBalances, monthOf } from "./ledger";

export const ROLE_LINE: Record<PotRole, PlanLineKey> = {
  rent: "rent",
  emergency: "savings",
  bills: "bills",
  transport: "transport",
  upkeep: "upkeep",
  personal: "upkeep",
  goal: "setAside",
  invest: "shortTerm",
};

const emptyPot = (
  id: string,
  name: string,
  role: PotRole,
  location: PotLocation,
  everyMonths = 0,
): MoneyPot => ({
  id,
  name,
  role,
  monthlyMinor: 0,
  location,
  fundId: "",
  targetMinor: 0,
  dueDate: "",
  everyMonths,
});

/** What the plan drawer starts from: names and roles, every amount 0. */
export const STARTER_POTS: MoneyPot[] = [
  emptyPot("rent", "Rent", "rent", "achieve"),
  emptyPot("emergency-money", "Emergency money", "emergency", "bank"),
  emptyPot("food", "Food", "upkeep", "cash"),
  emptyPot("transport", "Transport", "transport", "cash"),
  emptyPot("electricity", "Electricity", "bills", "momo"),
  emptyPot("internet", "Internet", "bills", "bank"),
  emptyPot("personal-care", "Personal care", "goal", "achieve", 3),
  emptyPot("household", "Household", "goal", "achieve", 3),
  emptyPot("extras", "Extras", "upkeep", "bank"),
];

const SAVED_ROLES: PotRole[] = ["rent", "emergency", "goal", "invest"];
const LIVING_ROLES: PotRole[] = ["bills", "transport", "upkeep"];

const sumPots = (pots: MoneyPot[]) => pots.reduce((acc, p) => acc + p.monthlyMinor, 0);

/** The plan in force for a month: the latest one starting on or before it. */
export function activeMoneyPlan(plans: MoneyPlan[], month: string): MoneyPlan | null {
  return (
    plans
      .filter((p) => p.startsOn <= month)
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0] ?? null
  );
}

export function planSummary(plan: MoneyPlan) {
  const savedMinor = sumPots(plan.pots.filter((p) => SAVED_ROLES.includes(p.role)));
  const total = sumPots(plan.pots);
  return {
    salaryMinor: plan.salaryMinor,
    savedMinor,
    costsMinor: total - savedMinor,
    unallocatedMinor: plan.salaryMinor - total,
  };
}

/** A day of a month, "YYYY-MM-DD"; a month too short for it uses its last day. */
function dayOfMonth(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

/** Paydays from `today` up to and including `due`; the 1st with no profile. */
function paydaysUntil(data: FinanceData, today: string, due: string): number {
  const payday = data.profile?.payday ?? 1;
  let count = 0;
  for (let m = monthOf(today); m <= monthOf(due); m = addMonths(m, 1)) {
    const day = dayOfMonth(m, payday);
    if (day >= today && day <= due) count++;
  }
  return count;
}

/** A repeating date moved on until it is today or later, keeping its day of the month. */
function rollForward(date: string, everyMonths: number, today: string): string {
  const day = Number(date.slice(8));
  let next = date;
  for (let n = everyMonths; everyMonths > 0 && next < today; n += everyMonths)
    next = dayOfMonth(addMonths(monthOf(date), n), day);
  return next;
}

/** A pot's balance, next due date and whether the paydays left will fill it in time. */
export function potStatus(pot: MoneyPot, plan: MoneyPlan, data: FinanceData, today: string) {
  const balanceMinor = pot.fundId ? (fundBalances(data.txns).get(pot.fundId) ?? 0) : null;
  const rentFund = pot.role === "rent" ? data.funds.find((f) => f.id === pot.fundId) : undefined;
  const nextDue =
    pot.role === "rent"
      ? rentFund?.targetDate || null
      : pot.dueDate
        ? rollForward(pot.dueDate, pot.everyMonths, today)
        : null;
  let targetMinor = pot.targetMinor;
  if (targetMinor <= 0 && pot.role === "goal") targetMinor = pot.monthlyMinor * pot.everyMonths;
  if (targetMinor <= 0) targetMinor = rentFund?.targetMinor ?? 0;
  // With no date there is nothing to be late for, and a one-off date already
  // past is over: nothing more can be done in time.
  const over = nextDue !== null && nextDue < today && pot.everyMonths === 0;
  const shortMinor =
    targetMinor > 0 && nextDue && !over
      ? Math.max(
          0,
          targetMinor - (balanceMinor ?? 0) - pot.monthlyMinor * paydaysUntil(data, today, nextDue),
        )
      : 0;
  return { balanceMinor, nextDue, targetMinor, onTrack: shortMinor === 0, shortMinor };
}

/** Whether an emergency pot's fund has reached the pot's target. */
function isFull(pot: MoneyPot, balances: Map<string, number>): boolean {
  return (
    pot.targetMinor > 0 && pot.fundId !== "" && (balances.get(pot.fundId) ?? 0) >= pot.targetMinor
  );
}

/** The pots as payday pays them: a full emergency pot's money goes to investing. */
export function effectivePots(plan: MoneyPlan, data: FinanceData): MoneyPot[] {
  const balances = fundBalances(data.txns);
  const pots = plan.pots.map((p) => ({ ...p }));
  const invest = pots.find((p) => p.role === "invest");
  if (!invest) return pots;
  for (const p of pots) {
    if (p.role !== "emergency" || !isFull(p, balances)) continue;
    invest.monthlyMinor += p.monthlyMinor;
    p.monthlyMinor = 0;
  }
  return pots;
}

export interface ChecklistItem {
  potId: string;
  name: string;
  location: PotLocation;
  amountMinor: number;
  fundId: string;
}

const LOCATION_ORDER: PotLocation[] = ["achieve", "bank", "momo", "cash"];

/**
 * What to do on payday: move into funds, withdraw in cash, or leave where it
 * lands. `amounts` (pot id → pesewas) is what payday actually pays each pot,
 * after the month's changes and any cut to fit the salary; a pot missing from
 * it gets nothing. Without it, the plan's own amounts are used.
 */
export function paydayChecklist(
  plan: MoneyPlan,
  data: FinanceData,
  amounts?: ReadonlyMap<string, number>,
) {
  const move: ChecklistItem[] = [];
  const withdraw: ChecklistItem[] = [];
  const leave: ChecklistItem[] = [];
  for (const p of effectivePots(plan, data)) {
    const amountMinor = amounts ? (amounts.get(p.id) ?? 0) : p.monthlyMinor;
    if (amountMinor <= 0) continue;
    const item = {
      potId: p.id,
      name: p.name,
      location: p.location,
      amountMinor,
      fundId: p.fundId,
    };
    if (p.location === "cash") withdraw.push(item);
    // An Achieve pot with no fund linked yet still has to be moved there.
    else if (p.fundId || p.location === "achieve") move.push(item);
    else leave.push(item);
  }
  move.sort((a, b) => LOCATION_ORDER.indexOf(a.location) - LOCATION_ORDER.indexOf(b.location));
  return { move, withdraw, leave };
}

/** An amount in pesewas, or 0 for one that isn't a number or is below zero. */
const amountOrZero = (minor: number) => (Number.isFinite(minor) && minor > 0 ? minor : 0);

export interface RaiseStep {
  label: string;
  amountMinor: number;
  potId: string;
}

/**
 * The pots for a new salary: a twelfth of the yearly rent rise first, then the
 * rest of the increase by the raise rule. Nothing is ever cut; `gapMinor` is
 * how far the pots exceed the new salary.
 */
export function raisePreview(
  plan: MoneyPlan,
  data: FinanceData,
  newSalaryMinor: number,
  yearlyRentRiseMinor: number,
) {
  // A salary or rent rise that isn't a number, or is below zero, counts as none.
  newSalaryMinor = amountOrZero(newSalaryMinor);
  yearlyRentRiseMinor = amountOrZero(yearlyRentRiseMinor);
  const pots = plan.pots.map((p) => ({ ...p }));
  const steps: RaiseStep[] = [];
  const add = (pot: MoneyPot, amountMinor: number) => {
    if (amountMinor <= 0) return;
    pot.monthlyMinor += amountMinor;
    steps.push({ label: pot.name, amountMinor, potId: pot.id });
  };
  const first = (role: PotRole) => pots.find((p) => p.role === role);
  const forYou = () => {
    let pot = first("personal");
    if (!pot) {
      const id = pots.some((p) => p.id === "for-you") ? "for-you-personal" : "for-you";
      pot = emptyPot(id, "For you", "personal", "bank");
      pots.push(pot);
    }
    return pot;
  };

  const rent = first("rent");
  const rentStep = rent ? Math.max(0, Math.round(yearlyRentRiseMinor / 12)) : 0;
  if (rent) add(rent, rentStep);

  const rest = Math.max(0, newSalaryMinor - plan.salaryMinor - rentStep);
  let living = Math.floor((rest * plan.raiseRule.livingPct) / 100);
  const personal = Math.floor((rest * plan.raiseRule.personalPct) / 100);
  let savings = rest - living - personal;

  const livingPots = pots.filter((p) => LIVING_ROLES.includes(p.role));
  if (livingPots.length === 0) {
    savings += living;
    living = 0;
  }

  const emergency = first("emergency");
  const invest = first("invest");
  const emergencyOpen = emergency && !isFull(emergency, fundBalances(data.txns));
  const saver = emergencyOpen ? emergency : (invest ?? emergency);
  if (saver) add(saver, savings);

  if (living > 0) {
    const total = sumPots(livingPots);
    const largest = livingPots.reduce((a, b) => (b.monthlyMinor > a.monthlyMinor ? b : a));
    const shares = livingPots.map((p) =>
      total > 0 ? Math.floor((living * p.monthlyMinor) / total) : 0,
    );
    const remainder = living - shares.reduce((a, b) => a + b, 0);
    livingPots.forEach((p, i) => add(p, shares[i] + (p === largest ? remainder : 0)));
  }

  // With nowhere to save it, the savings share is hers too.
  const yours = personal + (saver ? 0 : savings);
  if (yours > 0) add(forYou(), yours);

  return { pots, steps, gapMinor: Math.max(0, sumPots(pots) - newSalaryMinor) };
}

/**
 * How to split gig money: fill emergency to its target, invest `investPct`
 * (50 to 100) of what is left, then halve the rest between rent and her. A
 * part with no fund to go to stays with her. The emergency target is the
 * pot's own, else `emergencyTargetMinor` (the payday plan's, from the
 * profile's months of costs).
 */
export function gigSplit(
  plan: MoneyPlan,
  data: FinanceData,
  amountMinor: number,
  investPct: number = plan.gigRule.investPct,
  emergencyTargetMinor = 0,
) {
  // An amount that isn't a number, or is below zero, splits as nothing; a share
  // that isn't a number falls back to the plan's, and stays between 50 and 100.
  amountMinor = amountOrZero(amountMinor);
  if (!Number.isFinite(investPct)) investPct = plan.gigRule.investPct;
  investPct = Number.isFinite(investPct) ? Math.min(100, Math.max(50, investPct)) : 50;
  const potFor = (role: PotRole) => plan.pots.find((p) => p.role === role);
  const fundOf = (pot: MoneyPot | undefined) =>
    data.funds.find((f) => f.id === pot?.fundId && !f.archived)?.id ?? "";

  const emergency = potFor("emergency");
  const emergencyFundId = fundOf(emergency);
  // With no invest pot, the profile's short-term fund takes the invested share.
  const investFundId =
    fundOf(potFor("invest")) ||
    (data.funds.find((f) => f.id === data.profile?.shortTermFundId && !f.archived)?.id ?? "");
  const rentFundId = fundOf(potFor("rent"));

  const emergencyTarget =
    emergency && emergency.targetMinor > 0
      ? emergency.targetMinor
      : amountOrZero(emergencyTargetMinor);
  const gap =
    emergency && emergencyFundId
      ? Math.max(0, emergencyTarget - (fundBalances(data.txns).get(emergencyFundId) ?? 0))
      : 0;
  const emergencyMinor = Math.min(amountMinor, gap);
  const rest = amountMinor - emergencyMinor;
  const share = Math.floor((rest * investPct) / 100);
  const rentMinor = rentFundId ? Math.ceil((rest - share) / 2) : 0;
  // The invested share stays "invest" even with no fund to put it in yet.
  const investMinor = share;

  return {
    emergencyMinor,
    investMinor,
    rentMinor,
    personalMinor: rest - investMinor - rentMinor,
    emergencyFundId,
    investFundId,
    rentFundId,
  };
}
