// The owner's private finance section. Admin only: the sidebar hides it on the
// public read-only dashboard, TabContentExtra never renders it there, and
// /api/finance refuses anyone without the admin session.
import { useState } from "react";
import { TabHeader } from "@/components/ui/TabHeader";
import { FilterPills } from "@/components/ui/FilterPills";
import { ErrorBanner, RefreshControl } from "../shared/controls";
import { useFinance } from "./useFinance";
import { OverviewView } from "./OverviewView";
import { ProgressView } from "./ProgressView";
import { PlanView } from "./PlanView";
import { BriefView } from "./BriefView";
import { BillsView } from "./BillsView";
import { FundsView } from "./FundsView";
import { BudgetView } from "./BudgetView";
import { SpendingView } from "./SpendingView";
import { TransactionsView } from "./TransactionsView";
import { ExpectedView } from "./ExpectedView";
import { FinanceThemeContext, muted } from "./ui";

const VIEWS = [
  { key: "plan", label: "Plan" },
  { key: "bills", label: "Bills" },
  { key: "brief", label: "Brief" },
  { key: "overview", label: "Overview" },
  { key: "progress", label: "Progress" },
  { key: "funds", label: "Funds" },
  { key: "budget", label: "Budget" },
  { key: "spending", label: "Spending" },
  { key: "transactions", label: "Transactions" },
  { key: "expected", label: "Expected" },
] as const;

type View = (typeof VIEWS)[number]["key"];

const timeOf = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function FinanceTab({ theme }: { theme: "light" | "dark" }) {
  const state = useFinance();
  const [view, setView] = useState<View>("plan");

  async function refresh() {
    if (await state.refresh()) state.announce(`Updated ${timeOf(new Date())}`);
  }

  return (
    <FinanceThemeContext.Provider value={theme}>
      {/* The bottom padding lets the last row scroll clear of the site's
          floating chat button. */}
      <div className="finance-dash pb-24">
        <TabHeader
          theme={theme}
          title="Finance"
          subtitle="Your money, savings and goals. Only you can see this."
          customAction={
            <RefreshControl
              updatedAt={state.updatedAt}
              stale={state.stale}
              loading={state.loading}
              onRefresh={() => void refresh()}
            />
          }
        />
        <FilterPills
          tabs={VIEWS.map((v) => ({ key: v.key, label: v.label }))}
          active={view}
          onChange={(k) => setView(k as View)}
          theme={theme}
          navLabel="Finance views"
          className="mb-6"
        />
        {/* One polite region for the results of changes that close a form or
            take a row away, so they are heard without moving focus. */}
        <p role="status" className="sr-only">
          <span key={state.announcement.n}>{state.announcement.text}</span>
        </p>
        {state.error && (
          <div className="mb-4">
            <ErrorBanner message={state.error} onDismiss={state.clearError} />
          </div>
        )}
        {/* Read out through the status region above when it appears. */}
        {state.clientSyncError && (
          <p className="mb-4 text-sm" style={muted}>
            {state.clientSyncError}
          </p>
        )}
        {!state.loaded ? (
          <p className="text-sm" style={muted} role="status">
            {state.loading ? "Loading your finances…" : "Couldn't load your finances. Try Refresh."}
          </p>
        ) : (
          // Focus lands here when a change takes away the last row of a list.
          <div data-finance-view tabIndex={-1} className="outline-none">
            {view === "plan" && <PlanView state={state} />}
            {view === "bills" && <BillsView state={state} />}
            {view === "brief" && <BriefView state={state} />}
            {view === "overview" && <OverviewView state={state} />}
            {view === "progress" && <ProgressView state={state} />}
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
