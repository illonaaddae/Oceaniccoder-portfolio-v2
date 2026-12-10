// Bills and utilities: fixed bills with a due day, and prepaid top-ups (ECG
// power, water, data, airtime) with a monthly limit. Paying one records an
// ordinary expense in its category, so spending and the payday plan see it.
import { useRef, useState } from "react";
import type { Bill, BillInput } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { monthOf, today as todayOf } from "@/utils/finance/ledger";
import { billsThisMonth, type BillRow, type BillState } from "@/utils/finance/bills";
import { useConfirm } from "../../ConfirmContext";
import type { FinanceState } from "./useFinance";
import {
  Button,
  Card,
  DateField,
  FormError,
  MoneyField,
  Select,
  Stat,
  TextField,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  monthLabel,
  muted,
  strong,
  useFocusAfterRender,
  useFocusFirstField,
} from "./ui";

/** "2026-12-05" → "5 Dec". */
const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

const TONES: Record<"good" | "warn" | "bad", React.CSSProperties> = {
  good: {
    background: "var(--status-success-bg)",
    color: "var(--status-success-text)",
    borderColor: "var(--status-success-border)",
  },
  warn: {
    background: "var(--status-pending-bg)",
    color: "var(--status-pending-text)",
    borderColor: "var(--status-pending-border)",
  },
  bad: {
    background: "var(--status-failed-bg)",
    color: "var(--status-failed-text)",
    borderColor: "var(--status-failed-border)",
  },
};

function stateText(row: BillRow): { text: string; tone: keyof typeof TONES } {
  const labels: Record<BillState, () => { text: string; tone: keyof typeof TONES }> = {
    paid: () => ({ text: "Paid", tone: "good" }),
    due: () => ({ text: `Due ${dayLabel(row.dueOn!)}`, tone: "warn" }),
    soon: () => ({
      text:
        row.daysLeft === 0
          ? "Due today"
          : `${row.daysLeft === 1 ? "Due tomorrow" : `Due in ${row.daysLeft} days`} (${dayLabel(row.dueOn!)})`,
      tone: "warn",
    }),
    overdue: () => ({ text: `Overdue since ${dayLabel(row.dueOn!)}`, tone: "bad" }),
    within: () => ({
      text: `${cedis(row.paidMinor)} of ${cedis(row.bill.amountMinor)} used`,
      tone: "good",
    }),
    over: () => ({
      text: `${cedis(row.paidMinor - row.bill.amountMinor)} over the limit`,
      tone: "bad",
    }),
  };
  return labels[row.state]();
}

const KIND_OPTIONS: { value: Bill["type"]; label: string }[] = [
  { value: "fixed", label: "Fixed bill, due on a day each month" },
  { value: "prepaid", label: "Prepaid top-ups, with a monthly limit" },
];

/** Add a bill or change one. */
function BillForm({
  bill,
  onSave,
  onCancel,
}: {
  bill?: Bill;
  onSave: (input: BillInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(bill?.name ?? "");
  const [type, setType] = useState<Bill["type"]>(bill?.type ?? "fixed");
  const [amount, setAmount] = useState(minorToInput(bill?.amountMinor ?? 0));
  const [dueDay, setDueDay] = useState(bill && bill.dueDay ? String(bill.dueDay) : "");
  const [category, setCategory] = useState(bill?.category ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();

  const refuse = (message: string, field: string) => {
    setError(message);
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return refuse("Give the bill a name.", "name");
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null || amountMinor === 0)
      return refuse(
        type === "fixed" ? "Enter what the bill costs a month." : "Enter a monthly limit.",
        "amount",
      );
    const day = Number(dueDay);
    if (type === "fixed" && (!Number.isInteger(day) || day < 1 || day > 31))
      return refuse("The due day is a day of the month, 1 to 31.", "dueDay");
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: bill?.id,
        name: name.trim(),
        type,
        amountMinor,
        dueDay: type === "fixed" ? day : 0,
        category: category.trim(),
        archived: bill?.archived ?? false,
        expectedUpdatedAt: bill?.updatedAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the bill.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="space-y-4"
      aria-label={bill ? `Edit ${bill.name}` : "New bill"}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="Name"
          name="name"
          value={name}
          onChange={setName}
          required
          maxLength={60}
          placeholder="ECG prepaid, Internet, Netflix"
        />
        <Select label="Kind" value={type} options={KIND_OPTIONS} onChange={setType} required />
        <MoneyField
          label={type === "fixed" ? "Amount a month (GH₵)" : "Monthly limit (GH₵)"}
          name="amount"
          value={amount}
          onChange={setAmount}
          required
        />
        {type === "fixed" && (
          <TextField
            label="Due day of the month"
            name="dueDay"
            value={dueDay}
            onChange={setDueDay}
            required
            maxLength={2}
            hint="1 to 31; a shorter month uses its last day"
          />
        )}
        <TextField
          label="Spending category"
          name="category"
          value={category}
          onChange={setCategory}
          maxLength={40}
          hint="Spending in this category counts as paying it. Leave empty to use the name."
        />
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Save bill"}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/** Records a payment toward a bill: an expense in its category. */
function PayForm({
  row,
  state,
  onDone,
}: {
  row: BillRow;
  state: FinanceState;
  onDone: () => void;
}) {
  const { bill } = row;
  const [amount, setAmount] = useState(minorToInput(row.leftMinor || bill.amountMinor));
  const [date, setDate] = useState(todayOf());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null || amountMinor === 0) {
      setError("Enter what you paid.");
      focusField(formRef.current, "paid");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) =>
        financeApi.addTxn(
          {
            type: "expense",
            date,
            amountMinor,
            fundId: "",
            toFundId: "",
            category: bill.category,
            note: bill.name,
          },
          version,
        ),
      );
      state.announce(`Recorded ${cedis(amountMinor)} for ${bill.name}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record the payment.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-3 space-y-3"
      aria-label={`Record a payment for ${bill.name}`}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyField
          label={bill.type === "prepaid" ? "Top-up (GH₵)" : "Paid (GH₵)"}
          name="paid"
          value={amount}
          onChange={setAmount}
          required
        />
        <DateField label="Date" value={date} onChange={setDate} required />
      </div>
      <p className="text-xs" style={muted}>
        Saved as spending in &ldquo;{bill.category}&rdquo;. Delete it under Transactions to undo.
      </p>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Record payment"}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

const payId = (bill: Bill) => `bill-pay-${bill.id}`;
const editId = (bill: Bill) => `bill-edit-${bill.id}`;

function BillItem({ row, state }: { row: BillRow; state: FinanceState }) {
  const { bill } = row;
  const [mode, setMode] = useState<"view" | "pay" | "edit">("view");
  const [busy, setBusy] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const confirm = useConfirm();
  const focusAfter = useFocusAfterRender();
  const close = (id: string) => {
    setMode("view");
    focusAfter(() => document.getElementById(id));
  };
  const status = stateText(row);

  async function save(input: BillInput) {
    await state.mutate((v) => financeApi.saveBill(input, v));
    state.announce(`Saved ${input.name}`);
    close(editId(bill));
  }

  async function setArchived(archived: boolean) {
    setBusy(true);
    try {
      await state.mutate(
        (v) =>
          financeApi.saveBill(
            {
              id: bill.id,
              name: bill.name,
              type: bill.type,
              amountMinor: bill.amountMinor,
              dueDay: bill.dueDay,
              category: bill.category,
              archived,
              expectedUpdatedAt: bill.updatedAt,
            },
            v,
          ),
        { row: rowRef.current },
      );
      state.announce(`${archived ? "Archived" : "Restored"} ${bill.name}`);
    } catch (err) {
      state.report(err, `Couldn't ${archived ? "archive" : "restore"} it.`);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      message: `Delete ${bill.name}?`,
      description: "Payments already recorded for it stay under Transactions.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await state.mutate((v) => financeApi.deleteBill(bill.id, v), { row: rowRef.current });
      state.announce(`Deleted ${bill.name}`);
    } catch (err) {
      state.report(err, "Couldn't delete it.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "edit")
    return (
      <li className="py-3">
        <BillForm bill={bill} onSave={save} onCancel={() => close(editId(bill))} />
      </li>
    );

  return (
    <li ref={rowRef} className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p data-row-name tabIndex={-1} className="font-semibold outline-none" style={strong}>
            {bill.name}
          </p>
          <p className="text-xs" style={muted}>
            {bill.archived
              ? "Archived: not in the plan"
              : bill.type === "fixed"
                ? `${cedis(bill.amountMinor)} a month`
                : `Prepaid · limit ${cedis(bill.amountMinor)} a month`}
          </p>
        </div>
        {!bill.archived && (
          <span
            className="rounded-full border px-2 py-0.5 text-xs font-semibold"
            style={TONES[status.tone]}
          >
            {status.text}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {!bill.archived && mode === "view" && (
          <Button
            id={payId(bill)}
            onClick={() => setMode("pay")}
            label={`Record a payment for ${bill.name}`}
          >
            {bill.type === "prepaid" ? "Record top-up" : "Record payment"}
          </Button>
        )}
        <Button
          id={editId(bill)}
          variant="quiet"
          onClick={() => setMode("edit")}
          label={`Edit ${bill.name}`}
          disabled={busy}
        >
          Edit
        </Button>
        <Button
          variant="quiet"
          onClick={() => void setArchived(!bill.archived)}
          label={`${bill.archived ? "Restore" : "Archive"} ${bill.name}`}
          disabled={busy}
        >
          {bill.archived ? "Restore" : "Archive"}
        </Button>
        <Button
          variant="quiet"
          onClick={() => void remove()}
          label={`Delete ${bill.name}`}
          disabled={busy}
        >
          Delete
        </Button>
      </div>
      {mode === "pay" && <PayForm row={row} state={state} onDone={() => close(payId(bill))} />}
    </li>
  );
}

export function BillsView({ state }: { state: FinanceState }) {
  const [adding, setAdding] = useState(false);
  const focusAfter = useFocusAfterRender();
  const today = todayOf();
  const month = monthOf(today);
  const bills = state.data.bills ?? [];
  const summary = billsThisMonth(bills, state.data.txns, month, today);
  const archived = bills.filter((b) => b.archived).sort((a, b) => a.name.localeCompare(b.name));

  const closeAdd = () => {
    setAdding(false);
    focusAfter(() => document.getElementById("bill-add"));
  };

  async function add(input: BillInput) {
    await state.mutate((v) => financeApi.saveBill(input, v));
    state.announce(`Added ${input.name}`);
    closeAdd();
  }

  const rowFor = (bill: Bill): BillRow =>
    summary.rows.find((r) => r.bill.id === bill.id) ?? {
      bill,
      paidMinor: 0,
      leftMinor: 0,
      dueOn: null,
      daysLeft: null,
      state: "within",
    };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label={`Bills in ${monthLabel(month)}`} value={cedis(summary.totalMinor)} />
        <Stat label="Paid so far" value={cedis(summary.paidMinor)} />
        <Stat
          label="Still to pay"
          value={cedis(summary.leftMinor)}
          note="Your payday plan sets this aside as Bills and utilities."
        />
      </div>
      <Card title="Bills and utilities">
        {summary.rows.length === 0 ? (
          <p className="text-sm" style={muted}>
            No bills yet. Add monthly bills (internet, subscriptions, school fees) and prepaid
            top-ups (ECG power, water, data, airtime), and the payday plan puts money aside for
            them.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]" data-row-list tabIndex={-1}>
            {summary.rows.map((row) => (
              <BillItem key={row.bill.id} row={row} state={state} />
            ))}
          </ul>
        )}
        <div className="mt-4">
          {adding ? (
            <BillForm onSave={add} onCancel={closeAdd} />
          ) : (
            <div className="w-fit">
              <Button id="bill-add" variant="primary" onClick={() => setAdding(true)}>
                Add a bill
              </Button>
            </div>
          )}
        </div>
      </Card>
      {archived.length > 0 && (
        <Card title={`Archived bills (${archived.length})`}>
          <ul className="divide-y divide-[var(--border-subtle)]" data-row-list tabIndex={-1}>
            {archived.map((bill) => (
              <BillItem key={bill.id} row={rowFor(bill)} state={state} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
