import { useMemo, useRef, useState } from "react";
import type { ExpectedIncome } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { today } from "@/utils/finance/ledger";
import { cedisFor, suggestClientSplit } from "@/utils/finance/plan";
import { useConfirm } from "../../ConfirmContext";
import { INCOME_CATEGORIES } from "./TransactionsView";
import type { FinanceState } from "./useFinance";
import {
  Button,
  Card,
  FormError,
  MoneyField,
  Select,
  TextField,
  DateField,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  muted,
  strong,
  useFocusAfterRender,
  useFocusFirstField,
  usd,
} from "./ui";

/** "Q-2026-0003" or "INV-2026-0007" for an entry brought in from the site. */
function linkLabel(item: ExpectedIncome) {
  if (!item.link) return "";
  return item.link.type === "stage" ? item.link.quoteNumber : item.link.invoiceNumber;
}

/** A USD client payment still waiting for its amount in cedis. */
const needsCedis = (item: ExpectedIncome) => item.currency === "USD" && !item.amountMinor;

/** "7 Dec" for a "2026-12-07" day. */
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function fundChoices(state: FinanceState) {
  return [
    { value: "", label: "Keep as cash" },
    ...state.activeFunds.map((f) => ({ value: f.id, label: `Put into ${f.name}` })),
  ];
}

/** "Put it" value that shares the money between funds. Never a fund id (ids have no colon). */
const SPLIT = "split:";

interface SplitField {
  fundId: string;
  label: string;
  value: string;
}

const splitFieldName = (fundId: string) => `split-${fundId}`;

function ExpectedForm({
  item,
  state,
  onDone,
}: {
  item?: ExpectedIncome;
  state: FinanceState;
  onDone: () => void;
}) {
  const [source, setSource] = useState(item?.source ?? "");
  const [amount, setAmount] = useState(minorToInput(item?.amountMinor ?? 0));
  const [expectedDate, setExpectedDate] = useState(item?.expectedDate ?? "");
  const [depositFundId, setDepositFundId] = useState(() =>
    state.selectableFundId(item?.depositFundId ?? ""),
  );
  const [note, setNote] = useState(item?.note ?? "");
  // The item as it was when the form opened; the server refuses the save if it changed since.
  const [openedAt] = useState(item?.updatedAt);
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
    if (amountMinor === null) return refuseAmount("Amounts must be numbers like 1200 or 1,200.50.");
    if (!amountMinor && item?.currency !== "USD")
      return refuseAmount("Enter an amount more than zero.");
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) =>
        financeApi.saveExpected(
          {
            id: item?.id,
            source: source.trim(),
            amountMinor,
            expectedDate,
            depositFundId,
            note: note.trim(),
            expectedUpdatedAt: openedAt,
          },
          version,
        ),
      );
      state.announce(`Saved ${source.trim()}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save it.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="space-y-3"
      aria-label={item ? `Edit ${item.source}` : "Add expected income"}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="From"
          value={source}
          onChange={setSource}
          required
          maxLength={80}
          placeholder="Client balance, bonus, family"
        />
        <MoneyField
          label={item?.currency === "USD" ? "Amount in cedis (GH₵)" : "Amount (GH₵)"}
          name="amount"
          value={amount}
          onChange={setAmount}
          required={item?.currency !== "USD"}
        />
        <DateField label="Expected on" value={expectedDate} onChange={setExpectedDate} />
        <Select
          label="When it arrives"
          value={depositFundId}
          options={fundChoices(state)}
          onChange={setDepositFundId}
        />
        <TextField label="Note" value={note} onChange={setNote} maxLength={200} />
      </div>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function ReceiveForm({
  item,
  state,
  row,
  onDone,
}: {
  item: ExpectedIncome;
  state: FinanceState;
  /** The item's row, which moves to the other list once received. */
  row: React.RefObject<HTMLLIElement | null>;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(needsCedis(item) ? "" : minorToInput(item.amountMinor));
  const [date, setDate] = useState(item.sitePaidOn || today());
  const profile = state.data.profile;
  // Money never pointed at a fund starts as a split, when the plan is set up.
  // One whose fund was archived since stays as cash, as before.
  const [depositFundId, setDepositFundId] = useState(() =>
    profile && !item.depositFundId ? SPLIT : state.selectableFundId(item.depositFundId),
  );
  // Her own figures, once she edits a line; until then it follows the amount.
  const [ownLines, setOwnLines] = useState<SplitField[] | null>(null);
  const [category, setCategory] = useState("Freelance");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const refuse = (message: string, field: string) => {
    setError(message);
    focusField(formRef.current, field);
  };
  const refuseAmount = (message: string) => refuse(message, "amount");
  // A refusal about a split line shows on that line, so it is read with it.
  const [lineError, setLineError] = useState<{ fundId: string; message: string } | null>(null);
  const refuseLine = (message: string, fundId: string) => {
    setError(null);
    setLineError({ fundId, message });
    focusField(formRef.current, splitFieldName(fundId));
  };

  const splitting = depositFundId === SPLIT && profile !== null;
  const typedMinor = inputToMinor(amount) ?? 0;
  const suggested = useMemo(
    () =>
      splitting && profile
        ? suggestClientSplit(
            // This money is what is being split, so rent mustn't count it as on its way.
            { ...state.data, expected: state.data.expected.filter((e) => e.id !== item.id) },
            profile,
            typedMinor,
            today(),
          ).map((l) => ({
            fundId: l.fundId,
            label: l.label,
            value: minorToInput(l.amountMinor),
          }))
        : [],
    [splitting, profile, state.data, typedMinor, item.id],
  );
  const lines = ownLines ?? suggested;
  const editLine = (fundId: string, value: string) =>
    setOwnLines(lines.map((l) => (l.fundId === fundId ? { ...l, value } : l)));
  const splitMinor = lines.reduce((acc, l) => acc + (inputToMinor(l.value) ?? 0), 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null) return refuseAmount("Amounts must be numbers like 1200 or 1,200.50.");
    if (!amountMinor) return refuseAmount("Enter the amount that arrived.");
    const splits: { fundId: string; amountMinor: number }[] = [];
    if (splitting) {
      for (const l of lines) {
        const minor = inputToMinor(l.value);
        if (minor === null)
          return refuseLine("Amounts must be numbers like 1200 or 1,200.50.", l.fundId);
        if (minor > 0) splits.push({ fundId: l.fundId, amountMinor: minor });
      }
      if (splits.reduce((acc, l) => acc + l.amountMinor, 0) > amountMinor)
        return refuseLine("The split adds up to more than what arrived.", lines[0].fundId);
    }
    setSaving(true);
    setError(null);
    setLineError(null);
    try {
      await state.mutate(
        (version) =>
          financeApi.receiveExpected(
            {
              id: item.id,
              amountMinor,
              date,
              depositFundId: splitting ? "" : depositFundId,
              category,
              ...(splits.length > 0 && { splits }),
            },
            version,
          ),
        { row: row.current },
      );
      state.announce(`Recorded ${item.source} as received`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record it.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-3 space-y-3"
      aria-label={`Mark ${item.source} as received`}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MoneyField
          label="Amount that arrived (GH₵)"
          name="amount"
          value={amount}
          onChange={setAmount}
          required
        />
        <DateField label="Arrived on" value={date} onChange={setDate} required />
        <Select
          label="What it was"
          value={category}
          options={INCOME_CATEGORIES.map((c) => ({ value: c, label: c }))}
          onChange={setCategory}
        />
        <Select
          label="Put it"
          value={depositFundId}
          options={[
            ...fundChoices(state),
            ...(profile ? [{ value: SPLIT, label: "Split it between funds" }] : []),
          ]}
          onChange={(value) => {
            // A fresh choice starts from a fresh suggestion.
            setDepositFundId(value);
            setOwnLines(null);
            setLineError(null);
          }}
        />
      </div>
      {splitting && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="text-sm font-semibold" style={strong}>
            Suggested split
          </legend>
          {lines.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {lines.map((l) => (
                <MoneyField
                  key={l.fundId}
                  label={`${l.label} (GH₵)`}
                  name={splitFieldName(l.fundId)}
                  value={l.value}
                  onChange={(value) => editLine(l.fundId, value)}
                  error={lineError?.fundId === l.fundId ? lineError.message : null}
                />
              ))}
            </div>
          )}
          <p className="text-sm" style={muted}>
            {splitMinor > typedMinor
              ? `Over by ${cedis(splitMinor - typedMinor)}`
              : `Kept as cash: ${cedis(typedMinor - splitMinor)}`}
          </p>
        </fieldset>
      )}
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "It arrived"}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/** Links an entry typed by hand to the client payment brought in for the same money. */
function LinkForm({
  item,
  candidates,
  state,
  onDone,
}: {
  item: ExpectedIncome;
  candidates: ExpectedIncome[];
  state: FinanceState;
  onDone: () => void;
}) {
  const [importedId, setImportedId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const imported = candidates.find((c) => c.id === importedId);
    if (!imported) {
      setError("Choose the client payment this is.");
      // Select is a button that opens a list, not a native <select>.
      formRef.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) => financeApi.linkExpected(item.id, imported.id, version));
      state.announce(`Linked to ${linkLabel(imported)}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't link it.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-3 space-y-3"
      aria-label={`Link ${item.source} to a client payment`}
    >
      <p className="text-xs" style={muted}>
        If this is the same money as a payment from your quotes or invoices, link them. Yours keeps
        its fund, date and note, and the other entry goes, so it isn&apos;t counted twice.
      </p>
      <Select
        label="Same as"
        value={importedId}
        options={[
          { value: "", label: "Choose a client payment" },
          ...candidates.map((c) => ({
            value: c.id,
            label: `${c.source} · ${needsCedis(c) ? usd(c.foreignMinor ?? 0) : cedis(c.amountMinor)}`,
          })),
        ]}
        onChange={setImportedId}
      />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Linking…" : "Link"}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function ExpectedRow({ item, state }: { item: ExpectedIncome; state: FinanceState }) {
  const [mode, setMode] = useState<"view" | "edit" | "receive" | "link">("view");
  // Client payments sync brought in that a hand-typed entry could be the
  // same money as. An entry she typed and linked earlier is never offered:
  // linking removes the other entry.
  const candidates = item.linkKey
    ? []
    : state.data.expected.filter(
        (e) => e.status === "expected" && e.linkKey && e.id.startsWith("cp-"),
      );
  const paidOnSite = item.status === "expected" && Boolean(item.sitePaidOn);
  const converted = cedisFor(item, state.data.rates);
  // One tap records it only when nothing is in doubt: a cedi quote stage whose
  // amount is still what the site says, with a fund to go to. An invoice, a
  // USD payment, or an amount she changed opens the form for what arrived.
  const oneTap =
    paidOnSite &&
    // A quote stage's amount is fixed once accepted; an invoice's can be
    // revised between checks, so she confirms what arrived.
    item.link?.type === "stage" &&
    item.currency !== "USD" &&
    item.amountMinor > 0 &&
    !item.amountSetByOwner &&
    item.amountMinor === item.siteAmountMinor &&
    state.selectableFundId(item.depositFundId) !== "";
  const fundName = state.data.funds.find((f) => f.id === item.depositFundId)?.name;
  const confirm = useConfirm();
  // A change is running; its buttons stay disabled so it can't be sent twice.
  const [busy, setBusy] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  type Opener = "receive" | "edit" | "link";
  const openers = useRef<Partial<Record<Opener, HTMLButtonElement | null>>>({});
  const opener = (key: Opener) => (el: HTMLButtonElement | null) => {
    openers.current[key] = el;
  };
  const focusLater = useFocusAfterRender();
  /** Closes a form and puts focus back on the button that opened it. */
  const closeForm = (key: Opener) => {
    setMode("view");
    // The opener can be gone (after a link there is nothing left to link),
    // so the entry's name takes focus instead.
    focusLater(
      () => openers.current[key] ?? rowRef.current?.querySelector<HTMLElement>("[data-row-name]"),
    );
  };

  async function setStatus(status: "expected" | "cancelled") {
    setBusy(true);
    try {
      await state.mutate((version) => financeApi.setExpectedStatus(item.id, status, version), {
        row: rowRef.current,
      });
      state.announce(
        status === "cancelled"
          ? `Marked ${item.source} as not coming`
          : `${item.source} is expected again`,
      );
    } catch (err) {
      state.report(err, "Couldn't update it.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmReceived() {
    setBusy(true);
    try {
      await state.mutate(
        (version) =>
          financeApi.receiveExpected(
            {
              id: item.id,
              amountMinor: item.amountMinor,
              date: item.sitePaidOn ?? "",
              depositFundId: item.depositFundId,
              category: "Freelance",
            },
            version,
          ),
        { row: rowRef.current },
      );
      state.announce(`Recorded ${item.source} as received`);
    } catch (err) {
      state.report(err, "Couldn't record it.");
    } finally {
      setBusy(false);
    }
  }

  async function undoReceive() {
    const ok = await confirm({
      message: `Undo receiving ${item.source}?`,
      description:
        "Its income and any deposit it made are removed, and it goes back to expected so you can record it again.",
      confirmLabel: "Undo",
      variant: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await state.mutate((version) => financeApi.unreceiveExpected(item.id, version), {
        row: rowRef.current,
      });
      state.announce(`Undid receiving ${item.source}`);
    } catch (err) {
      state.report(err, "Couldn't undo it.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "edit")
    return (
      <li ref={rowRef} className="py-3">
        <ExpectedForm item={item} state={state} onDone={() => closeForm("edit")} />
      </li>
    );

  return (
    <li ref={rowRef} className="py-3 first:pt-0 last:pb-0" aria-labelledby={`expected-${item.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span
          id={`expected-${item.id}`}
          data-row-name
          tabIndex={-1}
          className="font-semibold"
          style={strong}
        >
          {item.source}
        </span>
        <span className="tabular-nums font-semibold" style={strong}>
          {needsCedis(item) && item.status !== "received"
            ? usd(item.foreignMinor ?? 0)
            : cedis(
                item.status === "received"
                  ? (item.receivedMinor ?? item.amountMinor)
                  : item.amountMinor,
              )}
        </span>
      </div>
      {item.link && (
        <p className="text-xs" style={muted}>
          From {linkLabel(item)}
        </p>
      )}
      <p className="text-xs" style={muted}>
        {item.status === "received"
          ? `Received ${item.receivedOn}${typeof item.receivedMinor === "number" && item.receivedMinor !== item.amountMinor ? ` · expected ${cedis(item.amountMinor)}` : ""}`
          : item.status === "cancelled"
            ? "Not coming"
            : `${item.expectedDate ? `Expected ${item.expectedDate}` : "No date yet"}${fundName ? ` · goes to ${fundName}` : ""}`}
      </p>
      {item.status === "expected" && needsCedis(item) && (
        <p className="text-xs" style={muted}>
          {converted.convertedAt
            ? `Counted as ≈ ${cedis(converted.amountMinor)} at ${shortDay(converted.convertedAt.day)}'s rate (GH₵ ${converted.convertedAt.rate} per US$). Enter the cedis that arrive.`
            : "Add the cedi amount to count it."}
        </p>
      )}
      {paidOnSite && (
        <p className="text-xs font-semibold" style={{ color: "var(--status-success-text)" }}>
          Paid on the site on {item.sitePaidOn}. Confirm it reached you.
        </p>
      )}
      {item.note && (
        <p className="text-xs" style={muted}>
          {item.note}
        </p>
      )}
      {mode === "receive" && (
        <ReceiveForm item={item} state={state} row={rowRef} onDone={() => closeForm("receive")} />
      )}
      {mode === "link" && (
        <LinkForm
          item={item}
          candidates={candidates}
          state={state}
          onDone={() => closeForm("link")}
        />
      )}
      {mode === "view" && item.status === "expected" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {paidOnSite ? (
            <Button
              ref={opener("receive")}
              variant="primary"
              label={`Paid. Confirm received: ${item.source}`}
              onClick={() => (oneTap ? void confirmReceived() : setMode("receive"))}
              disabled={busy}
            >
              Paid. Confirm received
            </Button>
          ) : (
            <Button
              ref={opener("receive")}
              variant="primary"
              label={`It arrived: ${item.source}`}
              onClick={() => setMode("receive")}
              disabled={busy}
            >
              It arrived
            </Button>
          )}
          <Button
            ref={opener("edit")}
            label={`Edit ${item.source}`}
            onClick={() => setMode("edit")}
            disabled={busy}
          >
            Edit
          </Button>
          <Button
            label={`Not coming: ${item.source}`}
            onClick={() => void setStatus("cancelled")}
            disabled={busy}
          >
            Not coming
          </Button>
          {candidates.length > 0 && (
            <Button
              ref={opener("link")}
              label={`Same as…: ${item.source}`}
              onClick={() => setMode("link")}
              disabled={busy}
            >
              Same as…
            </Button>
          )}
        </div>
      )}
      {item.status === "received" && (
        <div className="mt-2">
          <Button
            label={`Undo receiving ${item.source}`}
            onClick={() => void undoReceive()}
            disabled={busy}
          >
            Undo
          </Button>
        </div>
      )}
      {item.status === "cancelled" && (
        <div className="mt-2">
          <Button
            label={`Expect it again: ${item.source}`}
            onClick={() => void setStatus("expected")}
            disabled={busy}
          >
            Expect it again
          </Button>
        </div>
      )}
    </li>
  );
}

export function ExpectedView({ state }: { state: FinanceState }) {
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const focusLater = useFocusAfterRender();
  const closeAdd = () => {
    setAdding(false);
    focusLater(() => addRef.current);
  };
  const all = [...state.data.expected].sort((a, b) =>
    (a.expectedDate || "9").localeCompare(b.expectedDate || "9"),
  );
  const pending = all.filter((e) => e.status === "expected");
  const done = all.filter((e) => e.status !== "expected");
  const pendingTotal = pending.reduce(
    (acc, e) => acc + cedisFor(e, state.data.rates).amountMinor,
    0,
  );

  return (
    <div className="space-y-4">
      <p className="text-sm" style={muted}>
        Money you're waiting for: client balances, bonuses, family help. None of it counts in any
        total until you mark it as arrived; then it's recorded once, as income, and put where you
        choose. Payments still due on your quotes and invoices are added here by themselves.
      </p>
      {adding ? (
        <Card title="Add expected income">
          <ExpectedForm state={state} onDone={closeAdd} />
        </Card>
      ) : (
        <Button ref={addRef} variant="primary" onClick={() => setAdding(true)}>
          Add expected income
        </Button>
      )}
      <Card
        title="Waiting for"
        action={
          <span className="text-sm font-bold tabular-nums" style={strong}>
            {cedis(pendingTotal)}
          </span>
        }
      >
        {pending.length === 0 ? (
          <p className="text-sm" style={muted}>
            Nothing expected.
          </p>
        ) : (
          <ul
            data-row-list
            tabIndex={-1}
            className="divide-y"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {pending.map((e) => (
              <ExpectedRow key={e.id} item={e} state={state} />
            ))}
          </ul>
        )}
      </Card>
      {done.length > 0 && (
        <Card title="Arrived or not coming">
          <ul
            data-row-list
            tabIndex={-1}
            className="divide-y"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {done.map((e) => (
              <ExpectedRow key={e.id} item={e} state={state} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
