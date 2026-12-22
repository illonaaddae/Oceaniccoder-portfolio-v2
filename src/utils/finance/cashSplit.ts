// "Split my cash": cash on hand shared out across the pots the way the payday
// plan shares a salary, after keeping back what the month still needs for
// bills, transport and upkeep. The server records the deposits in one batch
// (splitCash).
import type { FinanceData, Fund, Profile } from "@/types/finance";
import { cashBalance, fundBalances, monthOf } from "./ledger";
import { fitPots, paydaySplit } from "./payday";
import { paydayPlan, type PaydayPlan } from "./plan";
import { planSpending } from "./planSpending";

export interface CashSplitPot {
  fundId: string;
  label: string;
  /** What the pot holds now. */
  beforeMinor: number;
  /** The suggested amount to put in. */
  amountMinor: number;
}

export interface CashSplit {
  cashMinor: number;
  /** Kept back for the rest of the month's living: planned less spent, never below 0. */
  keepMinor: number;
  /** Bills, transport and upkeep the plan wants this month, before any cut for rent. */
  livingPlannedMinor: number;
  livingSpentMinor: number;
  pots: CashSplitPot[];
}

/** What the plan wants for a line, before it was cut to fit the salary. */
const wanted = (plan: PaydayPlan, key: string) => {
  const line = plan.lines.find((l) => l.key === key);
  return line ? (line.reducedFromMinor ?? line.amountMinor) : 0;
};

/**
 * The suggested split of cash on hand. Every active pot is listed: first
 * those the plan pays into, in the plan's order, then the rest at 0. The
 * plan's pots share what is left after the living money is kept back, in
 * order, each up to what the plan asks of a payday.
 */
export function cashSplit(
  data: FinanceData,
  profile: Profile | null,
  funds: Fund[],
  today: string,
): CashSplit {
  const cashMinor = Math.max(0, cashBalance(data.txns));
  const balances = fundBalances(data.txns);
  const active = funds.filter((f) => !f.archived);
  const pot = (f: Fund, amountMinor: number): CashSplitPot => ({
    fundId: f.id,
    label: f.name,
    beforeMinor: balances.get(f.id) ?? 0,
    amountMinor,
  });
  if (!profile)
    return {
      cashMinor,
      keepMinor: 0,
      livingPlannedMinor: 0,
      livingSpentMinor: 0,
      pots: active.map((f) => pot(f, 0)),
    };

  const month = monthOf(today);
  const plan = paydayPlan(data, profile, month, today);
  const livingPlannedMinor =
    wanted(plan, "bills") + wanted(plan, "transport") + wanted(plan, "upkeep");
  const livingSpentMinor = planSpending(data, profile, month, today)?.spentMinor ?? 0;
  const keepMinor = Math.min(cashMinor, Math.max(0, livingPlannedMinor - livingSpentMinor));

  const planned = fitPots(paydaySplit(plan, data.funds, data.txns).pots, cashMinor - keepMinor);
  const pots: CashSplitPot[] = [];
  for (const p of planned) {
    const f = active.find((x) => x.id === p.fundId);
    if (f) pots.push(pot(f, p.amountMinor));
  }
  for (const f of active) if (!pots.some((p) => p.fundId === f.id)) pots.push(pot(f, 0));
  return { cashMinor, keepMinor, livingPlannedMinor, livingSpentMinor, pots };
}
