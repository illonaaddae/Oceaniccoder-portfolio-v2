// Activity: one month at a time. Spending against the payday plan, then
// every entry, with the full Record form for anything the quick box can't say.
import { useRef, useState } from "react";
import { currentMonth } from "@/utils/finance/ledger";
import { SpendingView } from "./SpendingView";
import { TransactionsView, TxnForm } from "./TransactionsView";
import type { FinanceState } from "./useFinance";
import { Button, Card, MonthField, useFocusAfterRender } from "./ui";

export function ActivityView({
  state,
  startRecording = false,
}: {
  state: FinanceState;
  /** Opens the Record form at once, from More options on Now. */
  startRecording?: boolean;
}) {
  const [month, setMonth] = useState(currentMonth());
  const [adding, setAdding] = useState(startRecording);
  const addRef = useRef<HTMLButtonElement>(null);
  const focusLater = useFocusAfterRender();
  const closeAdd = () => {
    setAdding(false);
    focusLater(() => addRef.current);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="fin-month">
          <MonthField label="Month" value={month} onChange={(v) => v && setMonth(v)} />
        </div>
        {!adding && (
          <Button ref={addRef} variant="primary" onClick={() => setAdding(true)}>
            Record a transaction
          </Button>
        )}
      </div>
      {adding && (
        <Card title="Record a transaction">
          <TxnForm state={state} onDone={closeAdd} />
        </Card>
      )}
      <SpendingView state={state} month={month} />
      <TransactionsView state={state} month={month} />
    </div>
  );
}
