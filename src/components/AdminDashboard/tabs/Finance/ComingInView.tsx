// Coming in: money expected (client payments from the site, and her own
// entries), received into pots or cash, and the day's cedi rates.
import { ExpectedView } from "./ExpectedView";
import { RatesCard } from "./RatesCard";
import type { FinanceState } from "./useFinance";

export function ComingInView({ state }: { state: FinanceState }) {
  return (
    <div className="space-y-6">
      <ExpectedView state={state} />
      <RatesCard rates={state.data.rates ?? []} />
    </div>
  );
}
