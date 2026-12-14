// The next payday's plan as the pots see it: what it puts into each pot, and
// the emergency fund's target. Null plan without a payday profile. Worked
// out once in FinanceTab and handed to Pots and the money drawer.
import { useMemo } from "react";
import { today as todayOf } from "@/utils/finance/ledger";
import { paydaySplit } from "@/utils/finance/payday";
import { nextPaydayMonth, paydayPlan, type PaydayPlan } from "@/utils/finance/plan";
import type { FinanceState } from "../useFinance";

export interface PotPlan {
  plan: PaydayPlan | null;
  perPayday: Map<string, number>;
  emergencyTargetMinor: number;
  /** The fullest active wealth pot: what a wealth pot without a target is measured against. */
  biggestWealthMinor: number;
}

export function usePotPlan(state: FinanceState): PotPlan {
  const { data, balances, activeFunds } = state;
  const today = todayOf();
  return useMemo(() => {
    const biggestWealthMinor = Math.max(
      0,
      ...activeFunds.filter((f) => f.group === "wealth").map((f) => balances.get(f.id) ?? 0),
    );
    const profile = data.profile;
    if (!profile)
      return { plan: null, perPayday: new Map(), emergencyTargetMinor: 0, biggestWealthMinor };
    const plan = paydayPlan(data, profile, nextPaydayMonth(profile, today), today);
    const { pots } = paydaySplit(plan, data.funds, data.txns);
    return {
      plan,
      perPayday: new Map(pots.map((p) => [p.fundId, p.amountMinor])),
      emergencyTargetMinor: plan.emergency.targetMinor,
      biggestWealthMinor,
    };
  }, [data, today, balances, activeFunds]);
}
