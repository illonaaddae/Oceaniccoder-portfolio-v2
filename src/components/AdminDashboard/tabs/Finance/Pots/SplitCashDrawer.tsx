// "Split my cash", in a side drawer: cash on hand shared out across the pots
// in one go. It starts from the payday plan's split, after keeping back what
// the month still needs for bills, transport and upkeep; every amount can be
// changed. One press records every deposit (financeApi.splitCash).
import { useMemo, useState } from "react";
import { financeApi } from "@/services/api/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { cashSplit, type CashSplit } from "@/utils/finance/cashSplit";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import type { FinanceState } from "../useFinance";
import {
  Button,
  DateField,
  FormError,
  MoneyField,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  useFocusFirstField,
  useTheme,
} from "../ui";

const short = (minor: number) =>
  cedis(minor)
    .replace(/^GH₵\s?/, "")
    .replace(/\.00$/, "");

export function SplitCashDrawer({
  state,
  open,
  onClose,
}: {
  state: FinanceState;
  open: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <DetailDrawer open={open} onClose={onClose} theme={theme} title="Split my cash">
      {open && <SplitCashForm state={state} onDone={onClose} />}
    </DetailDrawer>
  );
}

function SplitCashForm({ state, onDone }: { state: FinanceState; onDone: () => void }) {
  const today = todayOf();
  const split: CashSplit = useMemo(
    () => cashSplit(state.data, state.data.profile, state.data.funds, today),
    // Worked out once as the drawer opens, so a reload doesn't reset what she typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [date, setDate] = useState(today);
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      split.pots.map((p) => [p.fundId, p.amountMinor ? minorToInput(p.amountMinor) : ""]),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);

  const potMinor = (fundId: string) => inputToMinor(amounts[fundId] ?? "") ?? 0;
  const intoPots = split.pots.reduce((acc, p) => acc + potMinor(p.fundId), 0);
  const kept = split.cashMinor - intoPots;

  const refuse = (message: string, field: string) => {
    setError(null);
    setFieldError({ field, message });
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    for (const p of split.pots)
      if (inputToMinor(amounts[p.fundId] ?? "") === null)
        return refuse("Amounts must be numbers like 600 or 1,200.50.", `pot-${p.fundId}`);
    const first = split.pots[0] ? `pot-${split.pots[0].fundId}` : "";
    if (intoPots === 0) return refuse("Put an amount into at least one pot.", first);
    if (intoPots > split.cashMinor)
      return refuse(
        `The pots add up to ${cedis(intoPots - split.cashMinor)} more than your cash on hand.`,
        first,
      );
    const deposits = split.pots
      .map((p) => ({ fundId: p.fundId, amountMinor: potMinor(p.fundId) }))
      .filter((d) => d.amountMinor > 0);
    setSaving(true);
    setError(null);
    setFieldError(null);
    try {
      await state.mutate((version) => financeApi.splitCash({ date, deposits }, version));
      state.announce(
        `Moved ${cedis(intoPots)} into ${deposits.length === 1 ? "1 pot" : `${deposits.length} pots`}`,
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't split the cash.");
      setSaving(false);
    }
  }

  if (split.pots.length === 0)
    return <p className="cw-meta">No pots yet. Add one under Pots with New fund first.</p>;

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="fin-paid"
      aria-label="Split my cash"
      noValidate
    >
      <p className="fin-split-cash">
        <span>Cash on hand</span>
        <span className="fin-paid-total">{cedis(split.cashMinor)}</span>
      </p>

      <fieldset className="fin-paid-box">
        <legend className="fin-paid-legend">
          <span>Into pots</span>
          <span className="fin-paid-total">{cedis(intoPots)}</span>
        </legend>
        <ul className="fin-paid-pots">
          {split.pots.map((p) => (
            <li key={p.fundId} className="fin-paid-pot">
              <div className="fin-paid-pot-text">
                <span className="fin-paid-pot-name">{p.label}</span>
                <span className="fin-paid-pot-sub">
                  {`${short(p.beforeMinor)} → ${short(p.beforeMinor + potMinor(p.fundId))}`}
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
          ))}
        </ul>
      </fieldset>

      <div className="fin-paid-box">
        <p className="fin-paid-legend">
          <span>Stays as cash to spend</span>
          <span className="fin-paid-total" aria-live="polite">
            {cedis(Math.max(0, kept))}
          </span>
        </p>
        {split.livingPlannedMinor > 0 && (
          <p className="cw-meta">
            {`Bills, transport and upkeep: ${cedis(split.livingPlannedMinor)} planned this month, ${cedis(split.livingSpentMinor)} spent, so ${cedis(split.keepMinor)} was kept back to start with.`}
          </p>
        )}
        {kept < 0 && (
          <span className="cw-status fin-chip" data-tone="warn">
            {`${cedis(-kept)} more than your cash`}
          </span>
        )}
      </div>

      <DateField label="Date" value={date} onChange={setDate} required />

      <FormError message={error ?? fieldError?.message ?? null} />
      <div className="fin-paid-actions">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : `Move ${cedis(intoPots)} into pots`}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
