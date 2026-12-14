// The next payday's plan as the pots see it: what it puts into each pot, and
// the emergency fund's target. Null plan without a payday profile.
import { useMemo } from "react";
import { today as todayOf } from "@/utils/finance/ledger";
import { paydaySplit } from "@/utils/finance/payday";
import { nextPaydayMonth, paydayPlan, type PaydayPlan } from "@/utils/finance/plan";
import type { FinanceState } from "../useFinance";

export interface PotPlan {
  plan: PaydayPlan | null;
  perPayday: Map<string, number>;
  emergencyTargetMinor: number;
}

export function usePotPlan(state: FinanceState): PotPlan {
  const { data } = state;
  const today = todayOf();
  return useMemo(() => {
    const profile = data.profile;
    if (!profile) return { plan: null, perPayday: new Map(), emergencyTargetMinor: 0 };
    const plan = paydayPlan(data, profile, nextPaydayMonth(profile, today), today);
    const { pots } = paydaySplit(plan, data.funds, data.txns);
    return {
      plan,
      perPayday: new Map(pots.map((p) => [p.fundId, p.amountMinor])),
      emergencyTargetMinor: plan.emergency.targetMinor,
    };
  }, [data, today]);
}
