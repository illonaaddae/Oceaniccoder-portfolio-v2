// Setup: the payday plan's settings and the bills it pays.
import { BillsView } from "./BillsView";
import { PlanSettings } from "./PlanCards";
import type { FinanceState } from "./useFinance";

export function SetupView({ state }: { state: FinanceState }) {
  return (
    <div className="space-y-6">
      <PlanSettings state={state} />
      <BillsView state={state} />
    </div>
  );
}
