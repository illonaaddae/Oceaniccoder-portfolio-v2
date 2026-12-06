// The payday plan's settings: salary, payday, which funds are rent and the
// investment pots, the starting figures for transport and upkeep, and the
// savings rule. The first save sets the plan up.
import { useState } from "react";
import type { Profile } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { currentMonth } from "@/utils/finance/ledger";
import type { FinanceState } from "./useFinance";
import {
  Button,
  FormError,
  MoneyField,
  MonthField,
  Select,
  TextField,
  focusField,
  inputToMinor,
  minorToInput,
  useFocusFirstField,
} from "./ui";

const DEFAULTS = {
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  transportCategory: "Transport",
};

/** A whole number typed in a field, or null when it isn't one in range. */
function wholeIn(text: string, lo: number, hi: number): number | null {
  if (!/^\s*\d+\s*$/.test(text)) return null;
  const n = Number(text);
  return n >= lo && n <= hi ? n : null;
}

export function ProfileForm({
  state,
  onDone,
}: {
  state: FinanceState;
  /** Called after a save; omitted for the first-time setup, which has no Cancel. */
  onDone?: () => void;
}) {
  const profile: Profile | null = state.data.profile;
  const latest = profile?.salaries[profile.salaries.length - 1];
  const rentFunds = state.activeFunds.filter((f) => f.group === "rent");
  const [salary, setSalary] = useState(minorToInput(latest?.amountMinor ?? 0));
  const [from, setFrom] = useState(latest?.from ?? currentMonth());
  const [payday, setPayday] = useState(String(profile?.payday ?? DEFAULTS.payday));
  const [rentFundId, setRentFundId] = useState(() =>
    profile
      ? state.selectableFundId(profile.rentFundId)
      : rentFunds.length === 1
        ? rentFunds[0].id
        : "",
  );
  const [shortTermFundId, setShortTermFundId] = useState(() =>
    state.selectableFundId(profile?.shortTermFundId ?? ""),
  );
  const [longTermFundId, setLongTermFundId] = useState(() =>
    state.selectableFundId(profile?.longTermFundId ?? ""),
  );
  const [transport, setTransport] = useState(minorToInput(profile?.startTransportMinor ?? 0));
  const [upkeep, setUpkeep] = useState(minorToInput(profile?.startUpkeepMinor ?? 0));
  const [category, setCategory] = useState(
    profile?.transportCategory ?? DEFAULTS.transportCategory,
  );
  const [savingsPct, setSavingsPct] = useState(
    String(profile?.savingsSharePct ?? DEFAULTS.savingsSharePct),
  );
  const [months, setMonths] = useState(
    String(profile?.emergencyMonths ?? DEFAULTS.emergencyMonths),
  );
  const [shortPct, setShortPct] = useState(
    String(profile?.shortTermSharePct ?? DEFAULTS.shortTermSharePct),
  );
  const [openedAt] = useState(profile?.updatedAt);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();

  const fundOptions = [
    { value: "", label: "None" },
    ...state.activeFunds.map((f) => ({ value: f.id, label: f.name })),
  ];

  const refuse = (message: string, field: string) => {
    setError(message);
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(salary);
    if (!amountMinor) return refuse("Enter your take-home salary, like 6000.", "salary");
    const day = wholeIn(payday, 1, 31);
    if (day === null) return refuse("Payday is a day of the month, 1 to 31.", "payday");
    const startTransportMinor = inputToMinor(transport);
    if (startTransportMinor === null)
      return refuse("Amounts must be numbers like 400 or 1,200.50.", "transport");
    const startUpkeepMinor = inputToMinor(upkeep);
    if (startUpkeepMinor === null)
      return refuse("Amounts must be numbers like 400 or 1,200.50.", "upkeep");
    const savingsSharePct = wholeIn(savingsPct, 0, 100);
    if (savingsSharePct === null) return refuse("Savings share is 0 to 100.", "savingsPct");
    const emergencyMonths = wholeIn(months, 0, 24);
    if (emergencyMonths === null) return refuse("Emergency months are 0 to 24.", "months");
    const shortTermSharePct = wholeIn(shortPct, 0, 100);
    if (shortTermSharePct === null) return refuse("Short-term share is 0 to 100.", "shortPct");

    // A new start month adds a salary; the same month corrects that entry.
    const salaries = [
      ...(profile?.salaries ?? []).filter((s) => s.from !== from),
      { from, amountMinor },
    ].sort((a, b) => a.from.localeCompare(b.from));

    setSaving(true);
    setError(null);
    try {
      await state.mutate((version) =>
        financeApi.saveProfile(
          {
            salaries,
            payday: day,
            savingsSharePct,
            emergencyMonths,
            shortTermSharePct,
            startTransportMinor,
            startUpkeepMinor,
            transportCategory: category.trim() || DEFAULTS.transportCategory,
            rentFundId,
            shortTermFundId,
            longTermFundId,
            expectedUpdatedAt: openedAt,
          },
          version,
        ),
      );
      state.announce("Saved your payday plan settings");
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the settings.");
      setSaving(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="space-y-4"
      aria-label={profile ? "Plan settings" : "Set up your payday plan"}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyField
          label="Take-home salary (GH₵)"
          name="salary"
          value={salary}
          onChange={setSalary}
          required
          hint="What reaches your account each payday."
        />
        <MonthField
          label="Salary from"
          value={from}
          onChange={setFrom}
          hint="A new month keeps the old salary for earlier months."
        />
        <TextField
          label="Payday (day of the month)"
          name="payday"
          value={payday}
          onChange={setPayday}
          inputMode="decimal"
          maxLength={2}
          required
        />
        <Select
          label="Rent fund"
          value={rentFundId}
          options={fundOptions}
          onChange={setRentFundId}
        />
        <Select
          label="Short-term pot (within about 2 years)"
          value={shortTermFundId}
          options={fundOptions}
          onChange={setShortTermFundId}
        />
        <Select
          label="Long-term pot (5 years or more)"
          value={longTermFundId}
          options={fundOptions}
          onChange={setLongTermFundId}
        />
        <MoneyField
          label="Transport a month, roughly (GH₵)"
          name="transport"
          value={transport}
          onChange={setTransport}
          hint="Used until two months of spending are recorded."
        />
        <MoneyField
          label="Upkeep a month, roughly (GH₵)"
          name="upkeep"
          value={upkeep}
          onChange={setUpkeep}
          hint="Food, bills and everything else you spend on."
        />
        <TextField
          label="Spending category for transport"
          value={category}
          onChange={setCategory}
          maxLength={40}
          hint="Every other spending category counts as upkeep."
        />
        <TextField
          label="Savings share of salary (%)"
          name="savingsPct"
          value={savingsPct}
          onChange={setSavingsPct}
          inputMode="decimal"
          maxLength={3}
        />
        <TextField
          label="Emergency fund target (months of living costs)"
          name="months"
          value={months}
          onChange={setMonths}
          inputMode="decimal"
          maxLength={2}
          hint="Once reached, the savings share goes to investing."
        />
        <TextField
          label="Short-term share of investing (%)"
          name="shortPct"
          value={shortPct}
          onChange={setShortPct}
          inputMode="decimal"
          maxLength={3}
          hint="The rest goes to the long-term pot."
        />
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        {onDone && <Button onClick={onDone}>Cancel</Button>}
      </div>
    </form>
  );
}
