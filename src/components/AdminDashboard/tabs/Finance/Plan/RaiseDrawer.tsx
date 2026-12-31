// The new salary drawer: the new salary, any yearly rent rise and the month it
// starts. It shows the pots now and with the new salary side by side, the
// changes made, and any gap when the pots come to more than the new salary.
// Save makes a new plan from that month; the current plan stays as it is.
import { useId, useState } from "react";
import { LuCheck } from "react-icons/lu";
import type { MoneyPlan } from "@/types/finance";
import { addMonths, today as todayOf } from "@/utils/finance/ledger";
import { activeMoneyPlan, raisePreview } from "@/utils/finance/moneyPlan";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import { useDash } from "../../../shell/DashContext";
import type { FinanceState } from "../useFinance";
import {
  FormError,
  MoneyField,
  MonthField,
  cedis,
  focusField,
  inputToMinor,
  useFocusFirstField,
  useTheme,
} from "../ui";
import { MAX_POTS } from "./PlanDrawer";
import { longMonth, planMonthOf } from "./planMonth";

const NOT_A_NUMBER = "Amounts must be numbers like 300 or 1,250.50.";

export function RaiseDrawer({
  state,
  open,
  onClose,
}: {
  state: FinanceState;
  open: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const today = todayOf();
  const month = planMonthOf(state.data, today);
  const plan = activeMoneyPlan(state.data.moneyPlans ?? [], month);
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      theme={theme}
      size="wide"
      title="New salary"
      subtitle={plan ? `Now ${cedis(plan.salaryMinor)}` : undefined}
    >
      {open && plan && (
        <RaiseForm
          state={state}
          plan={plan}
          // The month after the plan's, or next month if that is later.
          firstMonth={[addMonths(month, 1), addMonths(today.slice(0, 7), 1)].sort()[1]}
          onDone={onClose}
        />
      )}
    </DetailDrawer>
  );
}

function RaiseForm({
  state,
  plan: openedPlan,
  firstMonth,
  onDone,
}: {
  state: FinanceState;
  plan: MoneyPlan;
  firstMonth: string;
  onDone: () => void;
}) {
  const { toast } = useDash();
  const captionId = useId();
  const stepsId = useId();
  // The plan as it was when the drawer opened, so a reload doesn't move it.
  const [plan] = useState(openedPlan);
  const [salary, setSalary] = useState("");
  const [rentRise, setRentRise] = useState("");
  const [startsOn, setStartsOn] = useState(firstMonth);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);
  // Typing in a field clears the refusal Save gave it.
  const typed = (field: string, set: (value: string) => void) => (value: string) => {
    if (fieldError?.field === field) setFieldError(null);
    set(value);
  };

  // Text that isn't an amount is said at once, under its field.
  const salaryBad = inputToMinor(salary) === null;
  const rentRiseBad = inputToMinor(rentRise) === null;
  const salaryMinor = inputToMinor(salary) ?? 0;
  const rentRiseMinor = inputToMinor(rentRise) ?? 0;
  const preview =
    salaryMinor > 0 && !rentRiseBad
      ? raisePreview(plan, state.data, salaryMinor, rentRiseMinor)
      : null;
  const gapMinor = preview?.gapMinor ?? 0;
  const tooManyPots = (preview?.pots.length ?? 0) > MAX_POTS;
  // Each reason Save does nothing is on screen: a field error, the gap or the pot limit.
  const unavailable = saving || salaryBad || rentRiseBad || gapMinor > 0 || tooManyPots;
  const nowById = new Map(plan.pots.map((p) => [p.id, p.monthlyMinor]));

  const refuse = (message: string, field: string) => {
    setError(null);
    setFieldError({ field, message });
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const parsedSalary = inputToMinor(salary);
    if (parsedSalary === null) return refuse(NOT_A_NUMBER, "salary");
    if (!parsedSalary) return refuse("Enter the new salary, more than zero.", "salary");
    const parsedRise = inputToMinor(rentRise);
    if (parsedRise === null) return refuse(NOT_A_NUMBER, "rentRise");
    setFieldError(null);
    if (startsOn <= plan.startsOn)
      return setError(`Choose a month after ${longMonth(plan.startsOn)}.`);
    if ((state.data.moneyPlans ?? []).some((p) => p.startsOn === startsOn))
      return setError(`There is already a plan from ${longMonth(startsOn)}.`);
    const { pots, gapMinor: gap } = raisePreview(plan, state.data, parsedSalary, parsedRise);
    if (gap > 0) return setError("The pots must add up to the new salary to save.");
    if (pots.length > MAX_POTS) return setError(`A plan holds at most ${MAX_POTS} pots.`);

    setSaving(true);
    setError(null);
    try {
      await state.saveMoneyPlan({
        startsOn,
        salaryMinor: parsedSalary,
        pots,
        raiseRule: plan.raiseRule,
        gigRule: plan.gigRule,
        expectNew: true,
      });
      toast.success(`Saved a new plan from ${longMonth(startsOn)}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the plan.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="fin-plan-form"
      aria-label="New salary"
      noValidate
    >
      <div className="fin-plan-form-top fin-raise-top">
        <MoneyField
          label="New salary (GH₵)"
          name="salary"
          value={salary}
          onChange={typed("salary", setSalary)}
          error={errorFor("salary") ?? (salaryBad ? NOT_A_NUMBER : null)}
          required
        />
        <MoneyField
          label="Yearly rent rise (GH₵)"
          name="rentRise"
          value={rentRise}
          onChange={typed("rentRise", setRentRise)}
          error={errorFor("rentRise") ?? (rentRiseBad ? NOT_A_NUMBER : null)}
        />
        <MonthField label="Starts in" value={startsOn} onChange={setStartsOn} />
      </div>

      {preview && (
        <>
          {/* Scrolls sideways on its own if a phone is too narrow for it. */}
          <div className="fin-raise-scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
            <table className="fin-raise-table">
              <caption id={captionId} className="fin-raise-caption">
                Pots now and from {longMonth(startsOn)}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Pot</th>
                  <th scope="col">Now</th>
                  <th scope="col">New</th>
                </tr>
              </thead>
              <tbody>
                {preview.pots.map((pot) => {
                  const now = nowById.get(pot.id);
                  const change = pot.monthlyMinor - (now ?? 0);
                  return (
                    <tr key={pot.id}>
                      <th scope="row">{pot.name}</th>
                      <td>{now === undefined ? "None" : cedis(now)}</td>
                      <td>
                        {cedis(pot.monthlyMinor)}
                        {change !== 0 && (
                          <>
                            {" "}
                            <span className="fin-raise-change">
                              {change > 0 ? "+" : "−"}
                              {cedis(Math.abs(change))}
                            </span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Salary</th>
                  <td>{cedis(plan.salaryMinor)}</td>
                  <td>{cedis(salaryMinor)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {preview.steps.length > 0 && (
            <div className="fin-raise-steps">
              <h3 id={stepsId} className="fin-plan-group-title">
                Changes
              </h3>
              {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
              <ul role="list" aria-labelledby={stepsId}>
                {preview.steps.map((step) => (
                  <li key={step.potId}>{`${step.label}: +${cedis(step.amountMinor)}`}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="fin-plan-form-foot">
        <p className="fin-plan-left" aria-live="polite">
          {gapMinor > 0
            ? `The new salary is ${cedis(gapMinor)} less than the pots. Edit the plan to cut them.`
            : tooManyPots
              ? `A plan holds at most ${MAX_POTS} pots, and this adds a For you pot. Edit the plan to make room.`
              : ""}
        </p>
        <FormError message={error} />
        <div className="fin-money-actions">
          <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onDone}>
            Cancel
          </button>
          <button
            type="submit"
            className="rd-btn rd-btn-primary cw-btn"
            aria-disabled={unavailable || undefined}
            onClick={(e) => {
              // Stays focusable while unavailable; a press does nothing.
              if (unavailable) e.preventDefault();
            }}
          >
            <LuCheck aria-hidden="true" />
            {saving ? "Saving…" : `Save as a new plan from ${longMonth(startsOn)}`}
          </button>
        </div>
      </div>
    </form>
  );
}
