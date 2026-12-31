// The owner's private finance section. Admin only: the sidebar hides it on the
// public read-only dashboard, TabContentExtra never renders it there, and
// /api/finance refuses anyone without the admin session.
import { useState } from "react";
import { LuArrowLeftRight, LuSplit } from "react-icons/lu";
import { Alert, RefreshButton, clockTime } from "../shared/listKit";
import { useFinance } from "./useFinance";
import { NowView, type GoTo } from "./Now/NowView";
import { PlanView } from "./Plan/PlanView";
import { PlanDrawer } from "./Plan/PlanDrawer";
import { RaiseDrawer } from "./Plan/RaiseDrawer";
import { GigDrawer } from "./Plan/GigDrawer";
import { PotsView } from "./PotsView";
import { ActivityView } from "./ActivityView";
import { ComingInView } from "./ComingInView";
import { BriefView } from "./BriefView";
import { SetupView } from "./SetupView";
import { MoneyDrawer, type MoneyTarget } from "./Pots/MoneyDrawer";
import { usePotPlan } from "./Pots/usePotPlan";
import { SplitCashDrawer } from "./Pots/SplitCashDrawer";
import { FinanceThemeContext } from "./ui";
import "./finance.css";

const VIEWS = [
  { key: "now", label: "Now" },
  { key: "plan", label: "Plan" },
  { key: "pots", label: "Pots" },
  { key: "activity", label: "Activity" },
  { key: "comingIn", label: "Coming in" },
  { key: "brief", label: "Brief" },
  { key: "setup", label: "Setup" },
] as const;

type View = (typeof VIEWS)[number]["key"];

export default function FinanceTab({ theme }: { theme: "light" | "dark" }) {
  const state = useFinance();
  const [view, setView] = useState<View>("now");
  // More options on Now opens Activity with the Record form already open.
  const [recordOpen, setRecordOpen] = useState(0);
  const expecting = state.data.expected.filter((e) => e.status === "expected").length;
  const potPlan = usePotPlan(state);
  // Move money in the header, on every view: it asks which pot first.
  const [money, setMoney] = useState<MoneyTarget | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [gigOpen, setGigOpen] = useState(false);

  function go(to: GoTo) {
    // The Record form takes focus itself as it opens.
    if (to === "activity-record") {
      setRecordOpen((n) => n + 1);
      setView("activity");
      return;
    }
    setView(to);
    // The area's top, so a keyboard user carries on from there.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-finance-view]")?.focus(),
    );
  }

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
            {state.loaded && state.activeFunds.length > 0 && state.cash > 0 && (
              <button
                type="button"
                className="rd-btn rd-btn-secondary cw-btn"
                onClick={() => setSplitting(true)}
              >
                <LuSplit aria-hidden="true" />
                Split my cash
              </button>
            )}
            {state.loaded && state.activeFunds.length > 0 && (
              <button
                type="button"
                className="rd-btn rd-btn-primary cw-btn"
                onClick={() => setMoney({ fundId: "", mode: "add" })}
              >
                <LuArrowLeftRight aria-hidden="true" />
                Move money
              </button>
            )}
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
              onClick={() => {
                setRecordOpen(0);
                setView(v.key);
              }}
            >
              {v.label}
              {v.key === "comingIn" && expecting > 0 && (
                <span className="fin-pill-count">
                  <span className="sr-only">, </span>
                  {expecting}
                  <span className="sr-only"> expected</span>
                </span>
              )}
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
          <div
            data-finance-view
            tabIndex={-1}
            className="fin-view"
            role="region"
            aria-label={`Finance: ${VIEWS.find((v) => v.key === view)?.label ?? ""}`}
          >
            {view === "now" && <NowView state={state} onGo={go} />}
            {view === "plan" && (
              <PlanView
                state={state}
                onEdit={() => setPlanOpen(true)}
                onRaise={() => setRaiseOpen(true)}
                onGig={() => setGigOpen(true)}
              />
            )}
            {view === "pots" && <PotsView state={state} potPlan={potPlan} onMoney={setMoney} />}
            {view === "activity" && (
              <ActivityView key={recordOpen} state={state} startRecording={recordOpen > 0} />
            )}
            {view === "comingIn" && <ComingInView state={state} />}
            {view === "brief" && <BriefView state={state} />}
            {view === "setup" && <SetupView state={state} />}
          </div>
        )}
        <MoneyDrawer
          state={state}
          target={money}
          onClose={() => setMoney(null)}
          potPlan={potPlan}
        />
        <SplitCashDrawer state={state} open={splitting} onClose={() => setSplitting(false)} />
        <PlanDrawer state={state} open={planOpen} onClose={() => setPlanOpen(false)} />
        <RaiseDrawer state={state} open={raiseOpen} onClose={() => setRaiseOpen(false)} />
        <GigDrawer state={state} open={gigOpen} onClose={() => setGigOpen(false)} />
      </div>
    </FinanceThemeContext.Provider>
  );
}
