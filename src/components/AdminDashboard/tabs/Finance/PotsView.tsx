// Pots: where the money is kept. Wealth figures, rent and its renewal, the
// emergency fund in months of costs, then every fund with its money moves.
import { useMemo } from "react";
import { LuLandmark, LuPercent, LuPiggyBank, LuBanknote } from "react-icons/lu";
import {
  currentMonth,
  dailyEquivalent,
  idsOf,
  monthSummary,
  today as todayOf,
} from "@/utils/finance/ledger";
import { nextPaydayMonth, paydayPlan } from "@/utils/finance/plan";
import { plannedWealth, planStreak } from "@/utils/finance/planSpending";
import { Kpi, KpiRow } from "../shared/listKit";
import { FundsView } from "./FundsView";
import { EmergencyCard, RentSection } from "./PlanCards";
import type { FinanceState } from "./useFinance";
import { cedis, monthLabel } from "./ui";

export function PotsView({ state }: { state: FinanceState }) {
  const month = currentMonth();
  const today = todayOf();
  const { data } = state;
  const profile = data.profile;

  const view = useMemo(() => {
    const wealthIds = idsOf(data.funds, "wealth");
    const wealth = [...wealthIds].reduce((a, id) => a + (state.balances.get(id) ?? 0), 0);
    const summary = monthSummary(data.txns, data.funds, month);
    if (!profile) return { wealth, summary, planned: 0, streak: 0, plan: null };
    return {
      wealth,
      summary,
      planned: plannedWealth(data, profile, month, today),
      streak: planStreak(data, profile, month, today),
      plan: paydayPlan(data, profile, nextPaydayMonth(profile, today), today),
    };
  }, [data, profile, month, today, state.balances]);

  const noIncome = view.summary.savingsRate === null;
  const rate = noIncome ? "–" : `${Math.round((view.summary.savingsRate ?? 0) * 100)}%`;
  const mon = monthLabel(month);

  return (
    <div className="space-y-6">
      <KpiRow loading={false}>
        <Kpi
          icon={LuLandmark}
          label="Personal wealth"
          money
          sub={view.streak > 0 ? `${view.streak}-month saving streak` : undefined}
        >
          {cedis(view.wealth)}
        </Kpi>
        <Kpi
          icon={LuPiggyBank}
          label={`Saved to wealth in ${mon}`}
          money
          sub={
            view.planned > 0
              ? `Plan ${cedis(view.planned)}, about ${cedis(dailyEquivalent(view.planned))} a day`
              : undefined
          }
        >
          {cedis(view.summary.savedToWealth)}
        </Kpi>
        <Kpi
          icon={LuPercent}
          label="Wealth savings rate"
          sub={noIncome ? `No income in ${monthLabel(month)}` : "Wealth saved ÷ income"}
        >
          {rate}
        </Kpi>
        <Kpi icon={LuBanknote} label={`Income in ${mon}`} money>
          {cedis(view.summary.income)}
        </Kpi>
      </KpiRow>
      {view.plan && profile && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <RentSection state={state} plan={view.plan} today={today} />
          <EmergencyCard
            plan={view.plan}
            hasFund={data.funds.some((f) => f.group === "emergency" && !f.archived)}
            goalMonths={profile.emergencyMonths}
          />
        </div>
      )}
      <FundsView state={state} />
    </div>
  );
}
