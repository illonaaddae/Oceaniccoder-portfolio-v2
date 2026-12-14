// One pot in a side drawer: its figures and progress, rent's renewal or the
// emergency cover, what it holds, its history, and every action on it (add,
// take out, pay for something, set an opening balance, edit, archive,
// delete). Adding and taking out open the money drawer.
import { useRef, useState } from "react";
import type { Fund } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { contributedInto, currentMonth, today as todayOf } from "@/utils/finance/ledger";
import type { PaydayPlan } from "@/utils/finance/plan";
import { inflatedTarget } from "@/utils/finance/plan";
import { neededPerMonth, progress, projectedMonth } from "@/utils/finance/projection";
import { useConfirm } from "../../../ConfirmContext";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import { FundForm } from "../FundForm";
import { EmergencyCard, RentSection } from "../PlanCards";
import type { FinanceState } from "../useFinance";
import {
  Button,
  DateField,
  FormError,
  MoneyField,
  ProgressBar,
  TextField,
  cedis,
  dayLabel,
  focusField,
  inputToMinor,
  monthLabel,
  useFocusAfterRender,
  useFocusFirstField,
  useTheme,
} from "../ui";
import type { MoveMode } from "./potFacts";

type FormType = "fund_spend" | "opening";

/** The two moves made in this drawer; adding and taking out have their own. */
const FORMS: Record<
  FormType,
  { button: string; name: (fund: string) => string; title: string; hint: string; submit: string }
> = {
  fund_spend: {
    button: "Pay for something",
    name: (fund) => `Pay for something from ${fund}`,
    title: "Pay for something",
    hint: "Spent on what this fund was for, such as the rent or the laptop.",
    submit: "Record payment",
  },
  opening: {
    button: "Set what it already holds",
    name: (fund) => `Set what it already holds for ${fund}`,
    title: "Money it already held",
    hint: "Money that was in this fund before you started tracking. It isn't counted as this month's saving.",
    submit: "Save",
  },
};

export const PRIORITY_LABEL: Record<number, string | null> = {
  1: "High priority",
  2: null,
  3: "Low priority",
};

function SpendForm({
  fund,
  state,
  type,
  onDone,
}: {
  fund: Fund;
  state: FinanceState;
  type: FormType;
  onDone: () => void;
}) {
  const form = FORMS[type];
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayOf());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const refuseAmount = (message: string) => {
    setError(message);
    focusField(formRef.current, "amount");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null) return refuseAmount("Amounts must be numbers like 300 or 1,250.50.");
    if (!amountMinor) return refuseAmount("Enter an amount more than zero.");
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) =>
        financeApi.addTxn(
          {
            type,
            date,
            amountMinor,
            fundId: fund.id,
            toFundId: "",
            category: type === "fund_spend" ? fund.name : "",
            note: note.trim(),
          },
          version,
        ),
      );
      state.announce(`Recorded ${cedis(amountMinor)} for ${fund.name}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record that.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="fin-pot-form"
      aria-label={`${form.title}: ${fund.name}`}
    >
      <div>
        <h3 className="fin-pot-form-title">{form.title}</h3>
        <p className="lp-hint">{form.hint}</p>
      </div>
      <MoneyField label="Amount (GH₵)" name="amount" value={amount} onChange={setAmount} required />
      <DateField label="Date" value={date} onChange={setDate} required />
      <TextField label="Note" value={note} onChange={setNote} maxLength={200} />
      <FormError message={error} />
      <div className="fin-paid-actions">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : form.submit}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

export function PotDrawer({
  state,
  fund,
  plan,
  onClose,
  onMoney,
}: {
  state: FinanceState;
  /** Null while closed. */
  fund: Fund | null;
  plan: PaydayPlan | null;
  onClose: () => void;
  onMoney: (fundId: string, mode: MoveMode) => void;
}) {
  const theme = useTheme();
  return (
    <DetailDrawer
      open={fund !== null}
      onClose={onClose}
      theme={theme}
      title={fund?.name ?? ""}
      subtitle={
        fund &&
        [fund.institution && `Held at ${fund.institution}`, fund.archived && "Archived"]
          .filter(Boolean)
          .join(" · ")
      }
    >
      {fund && (
        <PotDetail
          key={fund.id}
          state={state}
          fund={fund}
          plan={plan}
          onClose={onClose}
          onMoney={onMoney}
        />
      )}
    </DetailDrawer>
  );
}

function PotDetail({
  state,
  fund,
  plan,
  onClose,
  onMoney,
}: {
  state: FinanceState;
  fund: Fund;
  plan: PaydayPlan | null;
  onClose: () => void;
  onMoney: (fundId: string, mode: MoveMode) => void;
}) {
  const [mode, setMode] = useState<"view" | FormType | "edit">("view");
  const [error, setError] = useState<string | null>(null);
  // Archive or delete is running; both stay disabled so neither is sent twice.
  const [busy, setBusy] = useState(false);
  // The fund's updatedAt when the edit form opened; the server refuses the save if it changed since.
  const editOpenedAt = useRef<string | undefined>(undefined);
  const openers = useRef<Partial<Record<FormType | "edit", HTMLButtonElement | null>>>({});
  const opener = (key: FormType | "edit") => (el: HTMLButtonElement | null) => {
    openers.current[key] = el;
  };
  const focusLater = useFocusAfterRender();
  const closeForm = (key: FormType | "edit") => {
    setMode("view");
    focusLater(() => openers.current[key] ?? openers.current.edit);
  };
  const confirm = useConfirm();
  const month = currentMonth();
  const today = todayOf();
  const balance = state.balances.get(fund.id) ?? 0;
  // A goal with inflation saves toward what its target will cost by its date.
  const target = fund.group === "goal" ? inflatedTarget(fund, today) : fund.targetMinor;
  const saved = contributedInto(state.data.txns, new Set([fund.id]), month);
  const reach = projectedMonth(balance, fund.monthlyMinor, target, month, saved);
  const needed = neededPerMonth(balance, target, fund.targetDate, month, saved);
  const priority = fund.group === "goal" ? PRIORITY_LABEL[fund.priority ?? 2] : null;
  const history = state.data.txns
    .filter((t) => t.fundId === fund.id || t.toFundId === fund.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  async function setArchived(archived: boolean) {
    setBusy(true);
    try {
      await state.mutate((version) => financeApi.saveFund({ ...fund, archived }, version));
      setError(null);
      state.announce(`${archived ? "Archived" : "Restored"} ${fund.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update the fund.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      message: `Delete ${fund.name}?`,
      description: "It has no history, so nothing else changes.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await state.mutate((version) => financeApi.deleteFund(fund.id, version));
      state.announce(`Deleted ${fund.name}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the fund.");
      setBusy(false);
    }
  }

  if (mode === "edit")
    return (
      <FundForm
        fund={fund}
        onCancel={() => closeForm("edit")}
        onSave={async (input) => {
          await state.mutate((version) =>
            financeApi.saveFund({ ...input, expectedUpdatedAt: editOpenedAt.current }, version),
          );
          state.announce(`Saved ${input.name}`);
          closeForm("edit");
        }}
      />
    );

  return (
    <div className="fin-pot-detail">
      {priority && <span className="cw-status fin-chip">{priority}</span>}
      <dl className="fin-pot-figs">
        <div>
          <dt>Saved</dt>
          <dd>{cedis(balance)}</dd>
        </div>
        {fund.targetMinor > 0 && (
          <div>
            <dt>{target !== fund.targetMinor ? "Target (today's prices)" : "Target"}</dt>
            <dd>{cedis(fund.targetMinor)}</dd>
          </div>
        )}
        <div>
          <dt>Each month</dt>
          <dd>{cedis(fund.monthlyMinor)}</dd>
        </div>
      </dl>
      {target > 0 && (
        <div className="fin-pot-progress">
          {target !== fund.targetMinor && (
            <p className="cw-meta">
              With prices rising {fund.inflationPct}% a year, it will cost about {cedis(target)} by{" "}
              {dayLabel(fund.targetDate)}. The plan saves toward that.
            </p>
          )}
          <ProgressBar value={progress(balance, target)} label={`${fund.name} progress`} />
          <p className="cw-meta">
            {balance >= target
              ? "Target reached"
              : `${cedis(target - balance)} still to save. ${
                  reach
                    ? `At this pace: ${monthLabel(reach)}.`
                    : "Set a monthly amount to see when."
                }`}
            {fund.targetDate && needed !== null && balance < target && (
              <>
                {" "}
                To make {fund.targetDate}: {cedis(needed)} a month.
              </>
            )}
          </p>
        </div>
      )}

      {!fund.archived && (
        <div className="fin-paid-actions">
          <Button
            variant="primary"
            label={`Add money to ${fund.name}`}
            onClick={() => onMoney(fund.id, "add")}
          >
            Add money
          </Button>
          {balance > 0 && (
            <>
              <Button label={`Take out of ${fund.name}`} onClick={() => onMoney(fund.id, "take")}>
                Take out
              </Button>
              {/* Wealth is never spent from directly; the server refuses it too. */}
              {fund.group !== "wealth" && mode !== "fund_spend" && (
                <Button
                  ref={opener("fund_spend")}
                  label={FORMS.fund_spend.name(fund.name)}
                  onClick={() => setMode("fund_spend")}
                >
                  {FORMS.fund_spend.button}
                </Button>
              )}
            </>
          )}
          {history.length === 0 && mode !== "opening" && (
            <Button
              ref={opener("opening")}
              variant="quiet"
              label={FORMS.opening.name(fund.name)}
              onClick={() => setMode("opening")}
            >
              {FORMS.opening.button}
            </Button>
          )}
        </div>
      )}
      {(mode === "fund_spend" || mode === "opening") && (
        <SpendForm fund={fund} state={state} type={mode} onDone={() => closeForm(mode)} />
      )}

      {/* The plan's rent fund, whatever kind it was edited to. */}
      {plan && plan.rent?.fundId === fund.id && (
        <RentSection state={state} plan={plan} today={today} />
      )}
      {fund.group === "emergency" && plan && state.data.profile && (
        <EmergencyCard plan={plan} hasFund goalMonths={state.data.profile.emergencyMonths} />
      )}

      {fund.items.length > 0 && (
        <section className="fin-pot-sec" aria-label={`What ${fund.name} is for`}>
          <h3 className="fin-pot-sec-title">What it's for</h3>
          <ul className="fin-pot-items">
            {fund.items.map((it) => (
              <li key={it.id}>
                <span>
                  {it.boughtMinor !== null ? "✓ " : ""}
                  {it.name}
                </span>
                <span className="fin-pot-num">
                  {it.boughtMinor !== null
                    ? `Paid ${cedis(it.boughtMinor)}`
                    : it.ceilingMinor > it.budgetMinor
                      ? `${cedis(it.budgetMinor)} to ${cedis(it.ceilingMinor)}`
                      : cedis(it.budgetMinor)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {fund.notes && <p className="cw-meta">{fund.notes}</p>}

      <section className="fin-pot-sec" aria-label={`${fund.name} history`}>
        <h3 className="fin-pot-sec-title">History</h3>
        <ul className="fin-pot-history">
          {history.length === 0 && <li className="cw-meta">No history yet.</li>}
          {history.map((t) => {
            const into =
              t.type === "deposit" ||
              t.type === "opening" ||
              (t.type === "transfer" && t.toFundId === fund.id);
            return (
              <li key={t.id}>
                <span className="cw-meta">
                  {t.date} · {t.note || t.type.replace("_", " ")}
                </span>
                <span className="fin-pot-num">
                  {into ? "+" : "−"}
                  {cedis(t.amountMinor)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <FormError message={error} />
      <div className="fin-pot-quiet">
        <Button
          ref={opener("edit")}
          variant="quiet"
          label={`Edit ${fund.name}`}
          onClick={() => {
            editOpenedAt.current = fund.updatedAt;
            setMode("edit");
          }}
        >
          Edit
        </Button>
        <Button
          variant="quiet"
          label={`${fund.archived ? "Restore" : "Archive"} ${fund.name}`}
          onClick={() => void setArchived(!fund.archived)}
          disabled={busy}
        >
          {fund.archived ? "Restore" : "Archive"}
        </Button>
        {history.length === 0 && (
          <Button
            variant="quiet"
            label={`Delete ${fund.name}`}
            onClick={() => void remove()}
            disabled={busy}
          >
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
