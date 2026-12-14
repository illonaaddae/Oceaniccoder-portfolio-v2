// The payday on Now: what this payday needs and where the salary goes, as two
// bars or as a flow (her pick, remembered). When the salary falls short, she
// can count a client payment or her emergency savings to see it covered; that
// only changes the picture, nothing is recorded. "I got paid" records the
// salary in place; "Change the split" opens the split's lines for the month.
// Once recorded, a strip says so, with Undo.
import { useState } from "react";
import type { Profile } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { addMonths } from "@/utils/finance/ledger";
import { paydayOn, paydayPlan } from "@/utils/finance/plan";
import { fitPots, paydayRecord, paydaySplit } from "@/utils/finance/payday";
import { SplitLines, dayLabel } from "../PlanCards";
import type { FinanceState } from "../useFinance";
import { Button, Card, cedis, useFocusAfterRender } from "../ui";
import { CoverOptions, PaydayBars, type CoverOption } from "./PaydayBars";
import { coverChoices, coverPayday, monthsLeft, type CoverSource } from "./cover";
import { PaydayFlow } from "./PaydayFlow";
import { PaydayForm } from "./PaydayForm";
import { flowLines } from "./flowLines";

const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

const PAID_ID = "payday-paid";
const SPLIT_ID = "payday-split";
const UNDO_ID = "payday-undo";
const VIEW_KEY = "finance-payday-view";

type View = "bars" | "flow";

function savedView(): View | null {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "bars" || v === "flow" ? v : null;
  } catch {
    return null;
  }
}

export function PaydayPanel({
  state,
  profile,
  month,
  today,
}: {
  state: FinanceState;
  profile: Profile;
  month: string;
  today: string;
}) {
  const [mode, setMode] = useState<"view" | "paid" | "split">("view");
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusAfter = useFocusAfterRender();
  const plan = paydayPlan(state.data, profile, month, today);
  const day = paydayOn(profile, month);
  const record = paydayRecord(state.data.txns, month);
  const { pots, kept } = paydaySplit(plan, state.data.funds, state.data.txns);
  const lines = flowLines(
    plan,
    state.data.funds,
    state.data.txns,
    state.data.bills ?? [],
    profile.emergencyMonths,
  );
  const wait = daysFrom(today, day);

  const salary: CoverSource = {
    key: "salary",
    label: "Salary",
    sub: dayLabel(day, { year: false }),
    amountMinor: plan.salaryMinor,
    kind: "salary",
  };
  const emergency = {
    balanceMinor: plan.emergency.balanceMinor,
    monthlyCostsMinor: plan.emergency.monthlyCostsMinor,
  };
  const choices = coverChoices({
    expected: state.data.expected,
    rates: state.data.rates,
    rentFundId: plan.rent?.fundId ?? "",
    nextPayday: paydayOn(profile, addMonths(month, 1)),
    emergency,
  });
  const [counted, setCounted] = useState<ReadonlySet<string>>(() => new Set());
  const sources = [salary, ...choices.filter((c) => counted.has(c.key))];
  const salaryOnly = coverPayday(lines, [salary]);
  const cover = coverPayday(lines, sources);
  const withoutEmergency = coverPayday(
    lines,
    sources.filter((s) => s.kind !== "emergency"),
  );
  const [chosenView, setChosenView] = useState<View | null>(savedView);
  const view: View = chosenView ?? (salaryOnly.shortMinor > 0 ? "bars" : "flow");
  const pickView = (v: View) => {
    setChosenView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // Private mode: the pick lasts until the page reloads.
    }
  };
  const toggle = (key: string) => {
    const next = new Set(counted);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCounted(next);
    // The bars change silently, so say what is left.
    const left = coverPayday(lines, [salary, ...choices.filter((c) => next.has(c.key))]).shortMinor;
    state.announce(left > 0 ? `${cedis(left)} still not covered.` : "This payday is covered.");
  };
  const options: CoverOption[] = choices.map((c) => {
    const on = counted.has(c.key);
    if (c.kind === "emergency") {
      const use = on
        ? (cover.sourceUse.get(c.key) ?? 0)
        : Math.min(c.amountMinor, withoutEmergency.shortMinor);
      const months = `${monthsLeft(emergency, use)} of ${profile.emergencyMonths} months`;
      return {
        source: c,
        on,
        note:
          use > 0
            ? `${on ? "Uses" : "Would use"} ${cedis(use)}, leaving ${months}.`
            : `${months} saved.`,
      };
    }
    return {
      source: c,
      on,
      note: `${c.sub || "Expected"} ${dayLabel(c.dueOn ?? day, { year: false })}.`,
    };
  });
  // Shown with the payday picture, which needs a salary to draw.
  const showOptions =
    !record && salaryOnly.shortMinor > 0 && lines.length > 0 && plan.salaryMinor > 0;
  const coverOptions = showOptions ? (
    <CoverOptions
      shortMinor={salaryOnly.shortMinor}
      options={options}
      onToggle={toggle}
      onChangeSplit={() => setMode("split")}
    />
  ) : null;

  const status = record
    ? "Paid"
    : mode === "paid"
      ? "Recording"
      : wait > 1
        ? `In ${wait} days`
        : wait === 1
          ? "Tomorrow"
          : wait === 0
            ? "Today"
            : "Not recorded";

  const back = (id: string) => {
    setMode("view");
    focusAfter(() => document.getElementById(id));
  };

  async function undo() {
    if (undoing) return;
    setUndoing(true);
    setError(null);
    try {
      await state.mutate((version) => financeApi.undoPayday(month, version));
      state.announce("Payday undone. Nothing moved into the pots.");
      // I got paid isn't there when this month has no salary set.
      focusAfter(() => document.getElementById(PAID_ID) ?? document.getElementById(SPLIT_ID));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't undo the payday.");
    } finally {
      setUndoing(false);
    }
  }

  const keptMinor = record ? (record.income?.amountMinor ?? 0) - record.depositedMinor : 0;
  const rent = plan.rent;

  return (
    <Card
      title={`Payday · ${dayLabel(day, { year: false })}`}
      action={
        <span
          className="cw-status fin-chip"
          data-tone={record ? "ok" : wait < 0 ? "warn" : undefined}
        >
          {status}
        </span>
      }
    >
      {record && (
        <div className="fin-done" data-tone="ok">
          <div className="fin-done-text">
            <p className="fin-done-title">
              {`Salary recorded · ${cedis(record.depositedMinor)} moved into ${record.deposits.length} pot${record.deposits.length === 1 ? "" : "s"}`}
            </p>
            <p className="fin-done-sub">
              {`${dayLabel(record.income?.date ?? day, { year: false })} · ${cedis(Math.max(0, keptMinor))} kept to spend`}
            </p>
          </div>
          <Button id={UNDO_ID} onClick={() => void undo()} disabled={undoing}>
            {undoing ? "Undoing…" : "Undo"}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="lp-field-error">
          {error}
        </p>
      )}

      {mode === "paid" ? (
        <PaydayForm
          state={state}
          month={month}
          salaryMinor={plan.salaryMinor}
          pots={fitPots(pots, plan.salaryMinor)}
          kept={kept}
          // Recorded late, the salary still arrived on the payday.
          today={today > day ? day : today}
          onCancel={() => back(PAID_ID)}
          onDone={({ potCount }) => {
            state.announce(`Salary recorded. ${potCount} pot${potCount === 1 ? "" : "s"} filled.`);
            setMode("view");
            focusAfter(() => document.getElementById(UNDO_ID));
          }}
        />
      ) : mode === "split" ? (
        <div className="fin-split" id="payday-split-lines">
          <SplitLines state={state} plan={plan} month={month} />
          <div className="fin-paid-actions">
            <Button onClick={() => back(SPLIT_ID)}>Done</Button>
          </div>
        </div>
      ) : (
        <>
          {lines.length > 0 && plan.salaryMinor > 0 ? (
            <>
              <div
                className="dash-pills fin-view-pick"
                role="group"
                aria-label="Show the payday as"
              >
                {(["bars", "flow"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="dash-pill"
                    aria-pressed={view === v}
                    onClick={() => pickView(v)}
                  >
                    {v === "bars" ? "Bars" : "Flow"}
                  </button>
                ))}
              </div>
              {view === "bars" ? (
                <PaydayBars
                  cover={cover}
                  salaryOnly={salaryOnly}
                  sources={sources}
                  salaryMinor={plan.salaryMinor}
                  options={coverOptions}
                />
              ) : (
                <>
                  <PaydayFlow cover={cover} sources={sources} />
                  {coverOptions}
                </>
              )}
            </>
          ) : (
            <p className="cw-meta">No salary set for this month. Add one in Setup.</p>
          )}
          <div className="fin-payday-foot">
            <div className="fin-payday-chips">
              {plan.shortfallMinor > 0 && !showOptions && (
                <span className="cw-status fin-chip" data-tone="warn">
                  {`${cedis(plan.shortfallMinor)} short of what this payday needs`}
                </span>
              )}
              {rent && !rent.needsSetup && (
                <span className="cw-status fin-chip" data-tone={rent.atRisk ? "warn" : "ok"}>
                  {rent.atRisk
                    ? "Rent is at risk"
                    : rent.stillNeededMinor === 0
                      ? "Rent is covered"
                      : `Rent ${cedis(rent.balanceMinor)} of ${cedis(rent.targetMinor)}`}
                </span>
              )}
            </div>
            {!record && (
              <div className="fin-paid-actions">
                {plan.salaryMinor > 0 && (
                  <Button id={PAID_ID} variant="primary" onClick={() => setMode("paid")}>
                    I got paid
                  </Button>
                )}
                <Button id={SPLIT_ID} onClick={() => setMode("split")}>
                  Change the split
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
