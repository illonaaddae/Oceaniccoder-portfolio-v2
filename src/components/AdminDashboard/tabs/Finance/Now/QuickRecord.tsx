// One box to record money: "spent 45 trotro", "got 8000 from Prince",
// "500 into emergency". What it understood shows as chips and is read with
// the box; Record saves it like the full form. More options opens the full
// form under Activity.
import { useId, useMemo, useRef, useState } from "react";
import { LuPlus } from "react-icons/lu";
import { financeApi } from "@/services/api/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { quickExamples, readQuick } from "@/utils/finance/quickRecord";
import { TYPE_LABELS } from "../TransactionsView";
import type { FinanceState } from "../useFinance";
import { Button, cedis } from "../ui";

const PLACEHOLDER = "What happened? Type it or tap an example";

function dateChip(date: string, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function QuickRecord({
  state,
  onMoreOptions,
}: {
  state: FinanceState;
  onMoreOptions: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const today = todayOf();
  const profile = state.data.profile;

  const read = useMemo(
    () =>
      readQuick(text, {
        funds: state.activeFunds,
        bills: state.data.bills ?? [],
        today,
        transportCategory: profile?.transportCategory || "Transport",
      }),
    [text, state.activeFunds, state.data.bills, today, profile?.transportCategory],
  );
  const fundName = (fundId: string) => state.activeFunds.find((f) => f.id === fundId)?.name ?? "";
  const { txn } = read;
  const typed = text.trim() !== "";

  const chips: { key: string; text: string; from?: string; quiet?: boolean }[] = typed
    ? [
        { key: "type", text: TYPE_LABELS[txn.type] },
        ...(txn.amountMinor > 0 ? [{ key: "amount", text: cedis(txn.amountMinor) }] : []),
        ...(txn.type === "expense" || txn.type === "income"
          ? [{ key: "category", text: txn.category, from: read.categoryFrom }]
          : []),
        ...(txn.type === "transfer"
          ? [
              {
                key: "fund",
                text: `${fundName(txn.fundId) || "?"} → ${fundName(txn.toFundId) || "?"}`,
              },
            ]
          : txn.fundId
            ? [{ key: "fund", text: fundName(txn.fundId) }]
            : []),
        { key: "date", text: dateChip(txn.date, today) },
        ...(txn.type === "expense"
          ? [{ key: "cash", text: "From cash", quiet: true }]
          : txn.type === "income"
            ? [{ key: "cash", text: "Into cash", quiet: true }]
            : []),
      ]
    : [];
  const summary = chips.map((c) => c.text).join(", ");
  const examples = quickExamples({
    funds: state.activeFunds,
    bills: state.data.bills ?? [],
    today,
    transportCategory: profile?.transportCategory || "Transport",
  });

  const fillExample = (example: string) => {
    setText(example);
    setError(null);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // After React writes the value: the caret at the end, ready to change the number.
    requestAnimationFrame(() => input.setSelectionRange(example.length, example.length));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (read.missing) {
      setError(read.missing);
      inputRef.current?.focus();
      return;
    }
    const sent = text;
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) => financeApi.addTxn(txn, version));
      // The whole reading, so a wrong guess is heard, not just the amount.
      state.announce(`Recorded: ${summary}`);
      // Keep anything typed while it saved.
      setText((now) => (now === sent ? "" : now));
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record that.");
    } finally {
      setSaving(false);
    }
  }

  const hint = typed && read.missing ? read.missing : null;
  return (
    <form className="ov-panel fin-quick" onSubmit={submit} aria-label="Quick record">
      <div className="fin-quick-row">
        <LuPlus className="fin-quick-icon" aria-hidden="true" />
        <label htmlFor={`${id}-text`} className="sr-only">
          Record money
        </label>
        <input
          ref={inputRef}
          id={`${id}-text`}
          className="fin-quick-input"
          type="text"
          value={text}
          maxLength={200}
          autoComplete="off"
          placeholder={PLACEHOLDER}
          aria-describedby={`${id}-reads ${id}-msg`}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
      </div>
      <div className="fin-quick-foot">
        {!typed && (
          <div className="fin-quick-examples" role="group" aria-label="Examples">
            <span className="fin-quick-lead" aria-hidden="true">
              Try
            </span>
            {examples.map((x) => (
              <button key={x} type="button" className="fin-qexample" onClick={() => fillExample(x)}>
                {x}
              </button>
            ))}
          </div>
        )}
        {typed && (
          <span className="fin-quick-lead" aria-hidden="true">
            Will record
          </span>
        )}
        {typed && (
          <ul className="fin-quick-chips" aria-hidden="true">
            {chips.map((c) => (
              <li key={c.key} className="fin-qchip" data-quiet={c.quiet ? "" : undefined}>
                {c.text}
                {c.from && <span className="fin-qchip-from">{` from “${c.from}”`}</span>}
              </li>
            ))}
          </ul>
        )}
        <p id={`${id}-reads`} className="sr-only">
          {summary ? `Reads as: ${summary}.` : ""}
        </p>
        <div className="fin-quick-actions">
          <Button variant="quiet" onClick={onMoreOptions}>
            More options
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving…" : "Record"}
          </Button>
        </div>
      </div>
      <p
        id={`${id}-msg`}
        className={error ? "lp-field-error" : "lp-hint"}
        role={error ? "alert" : undefined}
        hidden={!error && !hint}
      >
        {error ?? hint}
      </p>
    </form>
  );
}
