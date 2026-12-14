// The owner's private finance section. Admin only: the sidebar hides it on the
// public read-only dashboard, TabContentExtra never renders it there, and
// /api/finance refuses anyone without the admin session.
import { useState } from "react";
import { Alert, RefreshButton, clockTime } from "../shared/listKit";
import { useFinance } from "./useFinance";
import { OverviewView } from "./OverviewView";
import { PlanView } from "./PlanView";
import { BriefView } from "./BriefView";
import { BillsView } from "./BillsView";
import { FundsView } from "./FundsView";
import { BudgetView } from "./BudgetView";
import { SpendingView } from "./SpendingView";
import { TransactionsView } from "./TransactionsView";
import { ExpectedView } from "./ExpectedView";
import { FinanceThemeContext } from "./ui";
import "./finance.css";

const VIEWS = [
  { key: "plan", label: "Plan" },
  { key: "bills", label: "Bills" },
  { key: "brief", label: "Brief" },
  { key: "overview", label: "Overview" },
  { key: "funds", label: "Funds" },
  { key: "budget", label: "Budget" },
  { key: "spending", label: "Spending" },
  { key: "transactions", label: "Transactions" },
  { key: "expected", label: "Expected" },
] as const;

type View = (typeof VIEWS)[number]["key"];

export default function FinanceTab({ theme }: { theme: "light" | "dark" }) {
  const state = useFinance();
  const [view, setView] = useState<View>("plan");

  async function refresh() {
    if (await state.refresh()) state.announce(`Updated ${clockTime(new Date())}`);
  }

  return (
    <FinanceThemeContext.Provider value={theme}>
      <div className="cw lp fin finance-dash">
        <header className="cw-head">
          <div className="cw-head-text">
            <h1>Finance</h1>
            {state.updatedAt && (
              <p className="cw-meta lp-updated">
                {state.stale
                  ? `Couldn't refresh. Last updated ${clockTime(state.updatedAt)}`
                  : `Updated ${clockTime(state.updatedAt)}`}
              </p>
            )}
          </div>
          <div className="cw-head-actions">
            <RefreshButton loading={state.loading} onRefresh={() => void refresh()} />
          </div>
        </header>
        <div className="dash-pills fin-views" role="group" aria-label="Finance views">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              className="dash-pill"
              aria-pressed={view === v.key}
              onClick={() => setView(v.key)}
            >
              {v.label}
            </button>
          ))}
        </div>
        {/* One polite region for the results of changes that close a form or
            take a row away, so they are heard without moving focus. */}
        <p role="status" className="sr-only">
          <span key={state.announcement.n}>{state.announcement.text}</span>
        </p>
        {state.error && <Alert onDismiss={state.clearError}>{state.error}</Alert>}
        {/* Read out through the status region above when it appears. */}
        {state.clientSyncError && <p className="cw-meta">{state.clientSyncError}</p>}
        {!state.loaded ? (
          <p className="cw-meta" role="status">
            {state.loading ? "Loading your finances…" : "Couldn't load your finances. Try Refresh."}
          </p>
        ) : (
          // Focus lands here when a change takes away the last row of a list.
          <div data-finance-view tabIndex={-1} className="fin-view">
            {view === "plan" && <PlanView state={state} />}
            {view === "bills" && <BillsView state={state} />}
            {view === "brief" && <BriefView state={state} />}
            {view === "overview" && <OverviewView state={state} />}
            {view === "funds" && <FundsView state={state} />}
            {view === "budget" && <BudgetView state={state} />}
            {view === "spending" && <SpendingView state={state} />}
            {view === "transactions" && <TransactionsView state={state} />}
            {view === "expected" && <ExpectedView state={state} />}
          </div>
        )}
      </div>
    </FinanceThemeContext.Provider>
  );
}
