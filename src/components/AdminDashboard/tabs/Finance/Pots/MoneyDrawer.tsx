// Money into, out of or between pots, in a side drawer: Add (from cash on
// hand or another pot), Take out (back to cash) or Move (to another pot).
// Opened from a pot's + it starts on that pot; from Move money in the
// header it asks which pot first.
import { useId, useState } from "react";
import { LuCheck } from "react-icons/lu";
import type { Fund } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { progress } from "@/utils/finance/projection";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import type { FinanceState } from "../useFinance";
import {
  DateField,
  FormError,
  MoneyField,
  ProgressBar,
  Select,
  TextField,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  useTheme,
} from "../ui";
import { moveAmounts, potFacts, type MoveMode } from "./potFacts";
import type { PotPlan } from "./usePotPlan";

const MODES: { key: MoveMode; label: string }[] = [
  { key: "add", label: "Add" },
  { key: "take", label: "Take out" },
  { key: "move", label: "Move" },
];

const CASH = "cash";

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

export interface MoneyTarget {
  /** The pot; "" to ask which. */
  fundId: string;
  mode: MoveMode;
}

export function MoneyDrawer({
  state,
  target,
  onClose,
  potPlan,
}: {
  state: FinanceState;
  /** Null while closed. */
  target: MoneyTarget | null;
  onClose: () => void;
  potPlan: PotPlan;
}) {
  const theme = useTheme();
  return (
    <DetailDrawer
      open={target !== null}
      onClose={onClose}
      theme={theme}
      title={<DrawerTitle state={state} target={target} />}
    >
      {target && (
        <MoneyForm
          // A fresh form for each opening.
          key={`${target.fundId}-${target.mode}`}
          state={state}
          target={target}
          onDone={onClose}
          potPlan={potPlan}
        />
      )}
    </DetailDrawer>
  );
}

function DrawerTitle({ state, target }: { state: FinanceState; target: MoneyTarget | null }) {
  const fund = state.data.funds.find((f) => f.id === target?.fundId);
  return <>{fund ? `Money for ${fund.name}` : "Move money"}</>;
}

function MoneyForm({
  state,
  target,
  onDone,
  potPlan: { perPayday, emergencyTargetMinor, biggestWealthMinor },
}: {
  state: FinanceState;
  target: MoneyTarget;
  onDone: () => void;
  potPlan: PotPlan;
}) {
  const formId = useId();
  const pots = state.activeFunds;
  const [fundId, setFundId] = useState(target.fundId);
  const [mode, setMode] = useState<MoveMode>(target.mode);
  const [amount, setAmount] = useState("");
  const [other, setOther] = useState(target.mode === "add" ? CASH : "");
  const [date, setDate] = useState(todayOf());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fund = pots.find((f) => f.id === fundId) ?? null;
  const balanceOf = (id: string) => state.balances.get(id) ?? 0;
  const facts = fund
    ? potFacts(fund, {
        balanceMinor: balanceOf(fund.id),
        perPaydayMinor: perPayday.get(fund.id) ?? 0,
        emergencyTargetMinor,
        biggestWealthMinor,
        today: todayOf(),
      })
    : null;
  const amountMinor = inputToMinor(amount) ?? 0;
  const others = pots.filter((f) => f.id !== fundId);
  const potOption = (f: Fund) => ({ value: f.id, label: `${f.name} · ${cedis(balanceOf(f.id))}` });

  const pickMode = (m: MoveMode) => {
    setMode(m);
    setError(null);
    setOther(m === "add" ? CASH : "");
  };

  const verb = mode === "add" ? "Add" : mode === "take" ? "Take out" : "Move";
  const after = facts ? facts.balanceMinor + (mode === "add" ? amountMinor : -amountMinor) : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!fund) {
      setError("Choose the pot first.");
      return;
    }
    const form = e.currentTarget as HTMLFormElement;
    const parsed = inputToMinor(amount);
    if (parsed === null) {
      setError("Amounts must be numbers like 300 or 1,250.50.");
      return focusField(form, "amount");
    }
    if (!parsed) {
      setError("Enter an amount more than zero.");
      return focusField(form, "amount");
    }
    if (mode === "move" && !other) {
      setError("Choose the pot to move it to.");
      return;
    }
    // The money leaves a pot: this one, or for Add the pot it comes from. The
    // server refuses an overdraw too; this says so before asking it.
    const from = mode === "add" ? pots.find((f) => f.id === other) : fund;
    if (from && parsed > balanceOf(from.id)) {
      setError(`${from.name} holds ${cedis(balanceOf(from.id))}, less than that.`);
      return focusField(form, "amount");
    }
    // From cash it is a deposit; from another pot, a transfer into this one.
    const txn =
      mode === "add"
        ? other === CASH
          ? { type: "deposit" as const, fundId: fund.id, toFundId: "" }
          : { type: "transfer" as const, fundId: other, toFundId: fund.id }
        : mode === "take"
          ? { type: "withdrawal" as const, fundId: fund.id, toFundId: "" }
          : { type: "transfer" as const, fundId: fund.id, toFundId: other };
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) =>
        financeApi.addTxn(
          { ...txn, date, amountMinor: parsed, category: "", note: note.trim() },
          version,
        ),
      );
      const to = pots.find((f) => f.id === other)?.name;
      state.announce(
        mode === "add"
          ? `Added ${cedis(parsed)} to ${fund.name}`
          : mode === "take"
            ? `Took ${cedis(parsed)} out of ${fund.name}`
            : `Moved ${cedis(parsed)} from ${fund.name} to ${to}`,
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record that.");
      setSaving(false);
    }
  }

  return (
    <form
      id={formId}
      onSubmit={submit}
      className="fin-money"
      aria-label={`${verb} money`}
      noValidate
    >
      {!target.fundId && (
        <Select
          label="Pot"
          value={fundId}
          options={pots.map(potOption)}
          onChange={(v) => {
            setFundId(v);
            setOther(mode === "add" ? CASH : "");
          }}
          required
        />
      )}
      {fund && (
        <>
          <div className="fin-seg" role="group" aria-label="What to do">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={mode === m.key}
                onClick={() => pickMode(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="fin-money-amount">
            <MoneyField
              label="Amount (GH₵)"
              name="amount"
              value={amount}
              onChange={setAmount}
              required
            />
            {facts && (
              <div className="fin-amounts" role="group" aria-label="Quick amounts">
                {moveAmounts(mode, facts).map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    className="fin-amount"
                    aria-pressed={amountMinor === a.minor}
                    onClick={() => setAmount(minorToInput(a.minor))}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {mode === "add" && (
            <Select
              label="From"
              value={other}
              options={[
                { value: CASH, label: `Cash on hand · ${cedis(state.cash)}` },
                ...others.map(potOption),
              ]}
              onChange={setOther}
              required
            />
          )}
          {mode === "move" && (
            <Select
              label="To"
              value={other}
              options={others.map(potOption)}
              onChange={setOther}
              required
            />
          )}
          <DateField label="Date" value={date} onChange={setDate} required />
          <TextField label="Note" value={note} onChange={setNote} maxLength={200} />
          {/* No preview of an overdraw: submitting says why it can't happen. */}
          {facts && after >= 0 && (
            <div className="fin-money-preview">
              <p className="fin-money-preview-head">
                <span className="fin-money-preview-name">{fund.name}</span>
                <span className="fin-money-preview-fig">
                  {`${whole(facts.balanceMinor)} → `}
                  <strong>{whole(after)}</strong>
                  {facts.goalMinor > 0 && ` of ${whole(facts.goalMinor)}`}
                </span>
              </p>
              {facts.goalMinor > 0 && (
                <>
                  <ProgressBar
                    value={progress(Math.max(0, after), facts.goalMinor)}
                    label={`${fund.name} after this`}
                  />
                  <p className="fin-money-preview-pct">
                    {`${Math.round(progress(Math.max(0, after), facts.goalMinor) * 100)}%`}
                  </p>
                </>
              )}
            </div>
          )}
        </>
      )}
      <FormError message={error} />
      <div className="fin-money-actions">
        <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onDone}>
          Cancel
        </button>
        <button
          type="submit"
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={saving || !fund || undefined}
        >
          <LuCheck aria-hidden="true" />
          {saving ? "Saving…" : amountMinor > 0 ? `${verb} ${whole(amountMinor)}` : `${verb} money`}
        </button>
      </div>
    </form>
  );
}
