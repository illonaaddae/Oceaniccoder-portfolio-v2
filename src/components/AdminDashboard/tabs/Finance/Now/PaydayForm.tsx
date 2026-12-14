// "I got paid", in place in the payday panel: the salary that arrived, the
// day, what goes into each pot (with each fund before and after), and what
// stays as cash. One press records it all (recordPayday).
import { useState } from "react";
import { financeApi } from "@/services/api/finance";
import type { PaydayKept, PaydayPot } from "@/utils/finance/payday";
import type { FinanceState } from "../useFinance";
import {
  Button,
  DateField,
  FormError,
  MoneyField,
  ProgressBar,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  useFocusFirstField,
} from "../ui";

const short = (minor: number) =>
  cedis(minor)
    .replace(/^GH₵\s?/, "")
    .replace(/\.00$/, "");

export function PaydayForm({
  state,
  month,
  salaryMinor,
  pots,
  kept,
  today,
  onDone,
  onCancel,
}: {
  state: FinanceState;
  month: string;
  salaryMinor: number;
  pots: PaydayPot[];
  kept: PaydayKept[];
  today: string;
  onDone: (summary: { potCount: number; intoPotsMinor: number }) => void;
  onCancel: () => void;
}) {
  const [salary, setSalary] = useState(minorToInput(salaryMinor));
  const [date, setDate] = useState(today);
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(pots.map((p) => [p.fundId, minorToInput(p.amountMinor)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);

  const salaryNow = inputToMinor(salary) ?? 0;
  const potMinor = (fundId: string) => inputToMinor(amounts[fundId] ?? "") ?? 0;
  const intoPots = pots.reduce((acc, p) => acc + potMinor(p.fundId), 0);
  const keptMinor = Math.max(0, salaryNow - intoPots);
  const over = intoPots - salaryNow;

  const refuse = (message: string, field: string) => {
    setError(null);
    setFieldError({ field, message });
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(salary);
    if (amountMinor === null)
      return refuse("Amounts must be numbers like 6500 or 6,500.", "salary");
    if (!amountMinor) return refuse("Enter the salary that arrived.", "salary");
    for (const p of pots)
      if (inputToMinor(amounts[p.fundId] ?? "") === null)
        return refuse("Amounts must be numbers like 600 or 1,200.50.", `pot-${p.fundId}`);
    if (intoPots > amountMinor)
      return refuse(
        `The pots add up to ${cedis(intoPots - amountMinor)} more than the salary.`,
        pots[0] ? `pot-${pots[0].fundId}` : "salary",
      );
    const deposits = pots
      .map((p) => ({ fundId: p.fundId, amountMinor: potMinor(p.fundId) }))
      .filter((d) => d.amountMinor > 0);
    setSaving(true);
    setError(null);
    setFieldError(null);
    try {
      await state.mutate((version) =>
        financeApi.recordPayday({ month, amountMinor, date, deposits }, version),
      );
      onDone({ potCount: deposits.length, intoPotsMinor: intoPots });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record the payday.");
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className="fin-paid" aria-label="Record this payday">
      <div className="fin-paid-top">
        <MoneyField
          label="Salary received (GH₵)"
          name="salary"
          value={salary}
          onChange={setSalary}
          required
          error={errorFor("salary")}
        />
        <DateField label="Arrived on" value={date} onChange={setDate} required />
      </div>

      {pots.length > 0 && (
        <fieldset className="fin-paid-box">
          <legend className="fin-paid-legend">
            <span>Into pots</span>
            <span className="fin-paid-total">{cedis(intoPots)}</span>
          </legend>
          <ul className="fin-paid-pots">
            {pots.map((p) => {
              const after = p.beforeMinor + potMinor(p.fundId);
              return (
                <li key={p.fundId} className="fin-paid-pot">
                  <div className="fin-paid-pot-text">
                    <span className="fin-paid-pot-name">{p.label}</span>
                    {p.goalMinor > 0 && (
                      <ProgressBar
                        value={after / p.goalMinor}
                        label={`${p.label} after this payday`}
                      />
                    )}
                    <span className="fin-paid-pot-sub">
                      {`${short(p.beforeMinor)} → ${short(after)}${p.goalMinor > 0 ? ` of ${short(p.goalMinor)}` : ""}`}
                    </span>
                  </div>
                  <MoneyField
                    label={`${p.label} (GH₵)`}
                    name={`pot-${p.fundId}`}
                    value={amounts[p.fundId] ?? ""}
                    onChange={(v) => setAmounts((a) => ({ ...a, [p.fundId]: v }))}
                    error={errorFor(`pot-${p.fundId}`)}
                  />
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <div className="fin-paid-box">
        <p className="fin-paid-legend">
          <span>Kept to spend</span>
          <span className="fin-paid-total">{cedis(keptMinor)}</span>
        </p>
        <ul className="fin-paid-kept">
          {kept.map((k) => (
            <li key={k.key}>
              <span>{k.label}</span>
              <span className="fin-paid-kept-amount">{cedis(k.amountMinor)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="fin-paid-meter">
        <p>
          <span>{`Into pots ${cedis(intoPots)} · kept ${cedis(keptMinor)}`}</span>
          {over > 0 ? (
            <span className="cw-status fin-chip" data-tone="warn">
              {`${cedis(over)} over`}
            </span>
          ) : null}
        </p>
        <ProgressBar
          value={salaryNow > 0 ? intoPots / salaryNow : 0}
          label="Share of the salary going into pots"
        />
      </div>

      <FormError message={error} />
      <div className="fin-paid-actions">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : `Move ${cedis(intoPots)} into pots`}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
