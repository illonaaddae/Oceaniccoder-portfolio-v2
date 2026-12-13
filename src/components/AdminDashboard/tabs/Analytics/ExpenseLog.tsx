import type React from "react";
import { useId, useRef, useState } from "react";
import { LuPlus, LuReceipt, LuTrash2 } from "react-icons/lu";
import { createExpense, deleteExpense } from "@/services/api/expenses";
import type { Expense } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { useConfirm } from "../../ConfirmContext";
import { formatMoney } from "../shared/money";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { Alert, focusNext } from "../shared/listKit";
import { EXPENSE_CATEGORY_LABELS } from "./metrics/revenue";
import { formatDay } from "./metrics/format";
import { dayOf, todayUTC } from "./metrics/range";

const PAGE_SIZE = 15;
const CURRENCIES = ["GHS", "USD", "EUR", "GBP", "NGN", "KES"];
const CATEGORIES = Object.keys(EXPENSE_CATEGORY_LABELS) as Expense["category"][];
const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c, label: c }));
const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY_LABELS[c] }));

const blankForm = () => ({
  description: "",
  amount: "",
  currency: "GHS",
  category: "domain" as Expense["category"],
  date: todayUTC(),
});

interface ExpenseLogProps {
  expenses: Expense[];
  setExpenses: (update: (prev: Expense[]) => Expense[]) => void;
  /** The list couldn't be read; adding still works. */
  loadFailed?: boolean;
  /** The list hasn't arrived yet. */
  loading?: boolean;
  theme: "light" | "dark";
}

/** Every logged expense, latest date first, with add and delete. */
export function ExpenseLog({
  expenses,
  setExpenses,
  loadFailed = false,
  loading = false,
  theme,
}: ExpenseLogProps) {
  const confirm = useConfirm();
  const formId = useId();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useDash();
  const addBtn = useRef<HTMLButtonElement>(null);
  const { page, setPage, pageItems, totalItems } = usePagination(expenses, PAGE_SIZE);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const amount = Number(form.amount);
    if (!form.description.trim() || !Number.isFinite(amount) || amount <= 0 || !form.date) {
      setError("Enter a description, an amount above zero and a date.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await createExpense({
        description: form.description.trim(),
        amount,
        currency: form.currency,
        category: form.category,
        date: form.date,
      });
      setExpenses((prev) =>
        [created, ...prev].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      );
      setForm(blankForm());
      setShowForm(false);
      setPage(1);
      toast.success(`Logged ${created.description}.`);
      focusNext(addBtn);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Couldn't log the expense: ${err.message}`
          : "Couldn't log the expense. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (exp: Expense) => {
    const ok = await confirm({
      message: `Delete "${exp.description}"?`,
      description: "The expense is removed for good and stops counting in the totals.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteExpense(exp.$id);
      setExpenses((prev) => prev.filter((e) => e.$id !== exp.$id));
      setPage(1);
      toast.success(`Deleted ${exp.description}.`);
      focusNext(addBtn);
    } catch (err) {
      setError(err instanceof Error ? `Couldn't delete: ${err.message}` : "Couldn't delete.");
    }
  };

  const set =
    <K extends keyof ReturnType<typeof blankForm>>(key: K) =>
    (value: ReturnType<typeof blankForm>[K]) =>
      setForm((f) => ({ ...f, [key]: value }));

  const close = () => {
    setShowForm(false);
    setError(null);
  };

  return (
    <section className="mr-log" aria-labelledby={`${formId}-title`}>
      <div className="mr-log-head">
        <h3 id={`${formId}-title`} className="mr-card-title">
          Expense log <span className="cw-meta">({expenses.length}, all dates)</span>
        </h3>
        <button
          ref={addBtn}
          type="button"
          onClick={() => {
            // An old delete error belongs to the list, not to the new form.
            setError(null);
            setShowForm(true);
          }}
          aria-haspopup="dialog"
          className="rd-btn rd-btn-secondary cw-btn"
        >
          <LuPlus aria-hidden="true" /> Add expense
        </button>
      </div>

      {error && !showForm && <Alert onDismiss={() => setError(null)}>{error}</Alert>}

      {expenses.length === 0 ? (
        <p className="mr-log-empty cw-meta">
          {loading
            ? "Loading expenses…"
            : loadFailed
              ? "Expenses couldn't load, so the log may be incomplete. Refresh to try again."
              : "No expenses logged yet. Track domains, hosting, tools and other costs here."}
        </p>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ul role="list" className="mr-log-list">
          {pageItems.map((exp) => (
            <li key={exp.$id} className="mr-log-row">
              <span className="ql-icon" aria-hidden="true">
                <LuReceipt />
              </span>
              <div className="mr-log-text">
                <p className="mr-log-name">{exp.description}</p>
                <p className="cw-meta">
                  {EXPENSE_CATEGORY_LABELS[exp.category] ?? exp.category} ·{" "}
                  {formatDay(dayOf(exp.date) ?? exp.date)}
                </p>
              </div>
              <p className="mr-log-amt">{formatMoney(exp.amount, exp.currency)}</p>
              <button
                type="button"
                onClick={() => void remove(exp)}
                aria-label={`Delete ${exp.description}`}
                className="cw-delete cw-icon-btn"
              >
                <LuTrash2 aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {totalItems > PAGE_SIZE && (
        <div className="mr-log-pages">
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </div>
      )}

      <DetailDrawer
        open={showForm}
        onClose={close}
        theme={theme}
        lead={
          <span className="qw-chip" aria-hidden="true">
            <LuReceipt />
          </span>
        }
        title="Add expense"
        subtitle="Domains, hosting, tools and other costs"
        footer={
          <>
            <button
              type="submit"
              form={`${formId}-form`}
              className="rd-btn rd-btn-primary cw-btn"
              aria-disabled={saving || undefined}
            >
              <LuPlus aria-hidden="true" /> {saving ? "Saving…" : "Log expense"}
            </button>
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={close}>
              Cancel
            </button>
          </>
        }
      >
        {error && (
          <Alert focus onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}
        <form id={`${formId}-form`} onSubmit={add} className="mr-exp-form" noValidate>
          <div className="lp-form-field mr-span">
            <label htmlFor={`${formId}-desc`} className="lp-label">
              Description
            </label>
            <input
              id={`${formId}-desc`}
              type="text"
              className="dash-field"
              value={form.description}
              onChange={(e) => set("description")(e.target.value)}
              placeholder="e.g. Domain renewal for client.com"
              required
              aria-required="true"
            />
          </div>
          <div className="lp-form-field">
            <label htmlFor={`${formId}-amount`} className="lp-label">
              Amount
            </label>
            <input
              id={`${formId}-amount`}
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              className="dash-field"
              value={form.amount}
              onChange={(e) => set("amount")(e.target.value)}
              placeholder="0.00"
              required
              aria-required="true"
            />
          </div>
          <div className="lp-form-field">
            <span id={`${formId}-currency`} className="lp-label">
              Currency
            </span>
            <CustomSelect
              value={form.currency}
              onChange={set("currency")}
              options={CURRENCY_OPTIONS}
              theme={theme}
              labelId={`${formId}-currency`}
            />
          </div>
          <div className="lp-form-field">
            <span id={`${formId}-category`} className="lp-label">
              Category
            </span>
            <CustomSelect
              value={form.category}
              onChange={(v) => set("category")(v as Expense["category"])}
              options={CATEGORY_OPTIONS}
              theme={theme}
              labelId={`${formId}-category`}
            />
          </div>
          <div className="lp-form-field">
            <span id={`${formId}-date`} className="lp-label">
              Date
              {/* A button can't carry aria-required; the name says it instead. */}
              <span className="sr-only">{" (required)"}</span>
            </span>
            <DatePicker
              value={form.date}
              onChange={set("date")}
              theme={theme}
              labelId={`${formId}-date`}
              placeholder="Pick a date"
            />
          </div>
        </form>
      </DetailDrawer>
    </section>
  );
}
