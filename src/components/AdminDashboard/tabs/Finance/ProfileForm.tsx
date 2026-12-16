// The payday plan's settings: salary, payday, which funds are rent and the
// investment pots, the starting figures for transport and upkeep, and the
// savings rule. The first save sets the plan up, creating any fund the plan
// needs that doesn't exist yet in the same save.
import { useState } from "react";
import { flushSync } from "react-dom";
import { FaChevronRight } from "react-icons/fa";
import type { Fund, NewPlanFunds, Profile, SalaryEntry } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { addMonths, currentMonth } from "@/utils/finance/ledger";
import { DEFAULT_CLIENT_EMERGENCY_SHARE_PCT } from "@/utils/finance/plan";
import type { FinanceState } from "./useFinance";
import {
  Button,
  DateField,
  FormError,
  MoneyField,
  MonthField,
  Select,
  TextField,
  focusField,
  inputToMinor,
  minorToInput,
  monthLabel,
  muted,
  cedis,
  focusRing,
  strong,
  useFocusFirstField,
  useTheme,
} from "./ui";

const DEFAULTS = {
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  clientEmergencySharePct: DEFAULT_CLIENT_EMERGENCY_SHARE_PCT,
  transportCategory: "Transport",
};

/** A fund slot's value that means "create one with these settings". */
const NEW = "new";

/** Fields that sit under More settings, which opens to show a refusal. */
const MORE_FIELDS = new Set(["savingsPct", "months", "shortPct", "clientPct"]);

/** A whole number typed in a field, or null when it isn't one in range. */
function wholeIn(text: string, lo: number, hi: number): number | null {
  if (!/^\s*\d+\s*$/.test(text)) return null;
  const n = Number(text);
  return n >= lo && n <= hi ? n : null;
}

export function ProfileForm({
  state,
  onSaved,
  onCancel,
}: {
  state: FinanceState;
  onSaved: () => void;
  /**
   * Shows Cancel, for settings opened in the Plan settings drawer, and keeps
   * Cancel and Save in a sticky row there. The first-time setup has none: it
   * is part of the page, so it doesn't take focus as it appears.
   */
  onCancel?: () => void;
}) {
  const profile: Profile | null = state.data.profile;
  const latest = profile?.salaries[profile.salaries.length - 1];
  // The salary fields edit the latest entry (so a wrong start month can be
  // corrected) until "Add a new salary" makes them a new entry. `earlier`
  // holds every other entry, each of which can be removed.
  const [earlier, setEarlier] = useState<SalaryEntry[]>(() =>
    (profile?.salaries ?? []).slice(0, -1),
  );
  /** A slot's funds: those of its kind, plus any fund it is already linked to. */
  const fundsFor = (group: Fund["group"], ...linked: (string | undefined)[]) =>
    state.activeFunds.filter((f) => f.group === group || linked.includes(f.id));
  const rentFunds = fundsFor("rent", profile?.rentFundId);
  const shortFunds = fundsFor("wealth", profile?.shortTermFundId);
  const longFunds = fundsFor("wealth", profile?.longTermFundId);
  const hasEmergency = state.activeFunds.some((f) => f.group === "emergency");
  /**
   * A slot's starting value: the fund it is linked to. Settings saved before
   * keep an unlinked slot unlinked. A first setup picks the only rent fund,
   * else creates the fund.
   */
  const startSlot = (saved: string, candidates: Fund[], onlyOne: boolean) => {
    const kept = state.selectableFundId(saved);
    if (kept) return kept;
    if (profile) return "";
    return onlyOne && candidates.length === 1 ? candidates[0].id : NEW;
  };
  /** Settings saved before always show the choice, so a slot can stay unused. */
  const showSlot = (candidates: Fund[]) => Boolean(profile) || candidates.length > 0;
  const [salary, setSalary] = useState(minorToInput(latest?.amountMinor ?? 0));
  const [from, setFrom] = useState(latest?.from ?? currentMonth());
  const [payday, setPayday] = useState(String(profile?.payday ?? DEFAULTS.payday));
  const [rentFundId, setRentFundId] = useState(() =>
    startSlot(profile?.rentFundId ?? "", rentFunds, true),
  );
  const [rentTarget, setRentTarget] = useState("");
  const [rentDate, setRentDate] = useState("");
  const [shortTermFundId, setShortTermFundId] = useState(() =>
    startSlot(profile?.shortTermFundId ?? "", shortFunds, false),
  );
  const [longTermFundId, setLongTermFundId] = useState(() =>
    startSlot(profile?.longTermFundId ?? "", longFunds, false),
  );
  const [transport, setTransport] = useState(minorToInput(profile?.startTransportMinor ?? 0));
  const [upkeep, setUpkeep] = useState(minorToInput(profile?.startUpkeepMinor ?? 0));
  const [savingsPct, setSavingsPct] = useState(
    String(profile?.savingsSharePct ?? DEFAULTS.savingsSharePct),
  );
  const [months, setMonths] = useState(
    String(profile?.emergencyMonths ?? DEFAULTS.emergencyMonths),
  );
  const [shortPct, setShortPct] = useState(
    String(profile?.shortTermSharePct ?? DEFAULTS.shortTermSharePct),
  );
  const [clientPct, setClientPct] = useState(
    String(profile?.clientEmergencySharePct ?? DEFAULTS.clientEmergencySharePct),
  );
  const [openedAt] = useState(profile?.updatedAt);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const theme = useTheme();
  const formRef = useFocusFirstField<HTMLFormElement>(Boolean(onCancel));
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);

  /** A slot leaves out the funds the other slots use, so no fund is in two of them. */
  const besides = (funds: Fund[], own: string, ...others: string[]) =>
    funds.filter((f) => f.id === own || !others.includes(f.id));
  const optionsOf = (funds: Fund[]) => [
    ...funds.map((f) => ({ value: f.id, label: f.name })),
    { value: NEW, label: "Create a new one" },
    // Only settings saved before can leave a slot unused.
    ...(profile ? [{ value: "", label: "Not used" }] : []),
  ];

  const refuse = (message: string, field: string) => {
    // A field under More settings can't take focus while it is closed.
    flushSync(() => {
      setFieldError({ field, message });
      if (MORE_FIELDS.has(field)) setMoreOpen(true);
    });
    focusField(formRef.current, field);
  };

  /**
   * Keeps the salary in the fields as an earlier one and empties the fields
   * for the new salary, which starts this month or the month after the
   * latest one, whichever is later, so it never replaces one already kept.
   */
  function addSalary() {
    const amountMinor = inputToMinor(salary);
    if (!amountMinor) return refuse("Enter the current salary before adding a new one.", "salary");
    if (earlier.some((s) => s.from === from))
      return setError(`${monthLabel(from)} already has a salary. Remove it or pick another month.`);
    setFieldError(null);
    setError(null);
    setEarlier((list) => [...list, { from, amountMinor }]);
    const thisMonth = currentMonth();
    const after = addMonths(from, 1);
    setSalary("");
    setFrom(after > thisMonth ? after : thisMonth);
    state.announce(
      `Kept ${cedis(amountMinor)} from ${monthLabel(from)} as an earlier salary. Enter the new one.`,
    );
    focusField(formRef.current, "salary");
  }

  function removeSalary(entry: SalaryEntry) {
    setEarlier((list) => list.filter((s) => s !== entry));
    state.announce(`Removed the salary from ${monthLabel(entry.from)}. Save to keep the change.`);
    focusField(formRef.current, "salary");
  }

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
    const clientEmergencySharePct = wholeIn(clientPct, 0, 100);
    if (clientEmergencySharePct === null)
      return refuse("The client money share is 0 to 100.", "clientPct");
    const rentTargetMinor = rentFundId === NEW ? inputToMinor(rentTarget) : 0;
    if (rentTargetMinor === null)
      return refuse("Amounts must be numbers like 10800 or 10,800.", "rentTarget");
    if (rentFundId === NEW && !rentTargetMinor)
      return refuse("Enter the year's rent, like 10800.", "rentTarget");

    const newFunds: NewPlanFunds = {};
    if (rentFundId === NEW)
      newFunds.rent = { name: "Rent", targetMinor: rentTargetMinor, targetDate: rentDate };
    if (!hasEmergency) newFunds.emergency = { name: "Emergency fund" };
    if (shortTermFundId === NEW) newFunds.shortTerm = { name: "Short-term pot" };
    if (longTermFundId === NEW) newFunds.longTerm = { name: "Long-term pot" };
    const slot = (value: string) => (value === NEW ? "" : value);

    // Refused rather than merged, so a kept salary is never dropped unseen.
    if (earlier.some((s) => s.from === from)) {
      setFieldError(null);
      return setError(`${monthLabel(from)} already has a salary. Remove it or pick another month.`);
    }
    const salaries = [...earlier, { from, amountMinor }].sort((a, b) =>
      a.from.localeCompare(b.from),
    );

    setSaving(true);
    setError(null);
    setFieldError(null);
    try {
      await state.mutate((version) =>
        financeApi.saveProfile(
          {
            salaries,
            payday: day,
            savingsSharePct,
            emergencyMonths,
            shortTermSharePct,
            clientEmergencySharePct,
            startTransportMinor,
            startUpkeepMinor,
            transportCategory: profile?.transportCategory ?? DEFAULTS.transportCategory,
            rentFundId: slot(rentFundId),
            shortTermFundId: slot(shortTermFundId),
            longTermFundId: slot(longTermFundId),
            ...(Object.keys(newFunds).length > 0 && { newFunds }),
            expectedUpdatedAt: openedAt,
          },
          version,
        ),
      );
      state.announce("Saved your payday plan settings");
      onSaved();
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
      // In the drawer the dialog already says "Plan settings"; a second name
      // on the form would be read out again.
      aria-label={onCancel ? undefined : profile ? "Plan settings" : "Set up your payday plan"}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MoneyField
          label="Take-home salary (GH₵)"
          name="salary"
          value={salary}
          onChange={setSalary}
          required
          hint="What reaches your account each payday."
          error={errorFor("salary")}
        />
        <MonthField
          label="Salary from"
          value={from}
          onChange={setFrom}
          hint="The first month this salary is paid."
        />
        {profile && (
          <div className="space-y-2 sm:col-span-2">
            {earlier.length > 0 && (
              <ul className="space-y-1" aria-label="Earlier salaries">
                {[...earlier].reverse().map((entry) => (
                  <li key={entry.from} className="flex items-center justify-between gap-2 text-sm">
                    <span style={muted}>
                      {cedis(entry.amountMinor)} from {monthLabel(entry.from)}
                    </span>
                    <Button
                      variant="quiet"
                      onClick={() => removeSalary(entry)}
                      label={`Remove the salary from ${monthLabel(entry.from)}`}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={addSalary}>Add a new salary</Button>
          </div>
        )}
        <TextField
          label="Payday (day of the month)"
          name="payday"
          value={payday}
          onChange={setPayday}
          inputMode="decimal"
          maxLength={2}
          required
          error={errorFor("payday")}
        />
        <MoneyField
          label="Transport a month, roughly (GH₵)"
          name="transport"
          value={transport}
          onChange={setTransport}
          hint="Used until two months of spending are recorded."
          error={errorFor("transport")}
        />
        <MoneyField
          label="Upkeep a month, roughly (GH₵)"
          name="upkeep"
          value={upkeep}
          onChange={setUpkeep}
          hint="Food and everything else you spend on, except transport and the bills you add under Bills."
          error={errorFor("upkeep")}
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold" style={strong}>
          Rent
        </legend>
        {showSlot(rentFunds) && (
          <Select
            label="Rent fund"
            value={rentFundId}
            options={optionsOf(besides(rentFunds, rentFundId, shortTermFundId, longTermFundId))}
            onChange={setRentFundId}
          />
        )}
        {rentFundId === NEW && (
          <>
            <p className="text-sm" style={muted}>
              Saving creates a Rent fund. Each payday puts some of your salary in it, so the
              year&apos;s rent is ready when it renews.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <MoneyField
                label="Rent for the year (GH₵)"
                name="rentTarget"
                value={rentTarget}
                onChange={setRentTarget}
                hint="What you pay at each renewal."
                error={errorFor("rentTarget")}
              />
              <DateField
                label="Rent renews on"
                value={rentDate}
                onChange={setRentDate}
                hint="The plan spreads the rent over the paydays before this date."
              />
            </div>
          </>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold" style={strong}>
          Savings and investing
        </legend>
        {!hasEmergency && (
          <p className="text-sm" style={muted}>
            Saving also creates an Emergency fund. Part of each salary goes there until it holds{" "}
            {wholeIn(months, 0, 24) ?? DEFAULTS.emergencyMonths} months of living costs, for when
            something unexpected happens.
          </p>
        )}
        {showSlot(shortFunds) || showSlot(longFunds) ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Short-term pot (within about 2 years)"
              value={shortTermFundId}
              options={optionsOf(besides(shortFunds, shortTermFundId, longTermFundId, rentFundId))}
              onChange={setShortTermFundId}
            />
            <Select
              label="Long-term pot (5 years or more)"
              value={longTermFundId}
              options={optionsOf(besides(longFunds, longTermFundId, shortTermFundId, rentFundId))}
              onChange={setLongTermFundId}
            />
          </div>
        ) : (
          <p className="text-sm" style={muted}>
            Saving creates a Short-term pot and a Long-term pot for what is left after rent, living
            costs and savings: short-term for money you may need within about 2 years, long-term for
            5 years or more.
          </p>
        )}
      </fieldset>

      <details
        open={moreOpen}
        onToggle={(e) => setMoreOpen(e.currentTarget.open)}
        className="space-y-3"
      >
        <summary
          className={`flex min-h-[44px] cursor-pointer list-none items-center text-sm [&::-webkit-details-marker]:hidden font-semibold rounded ${focusRing(theme)}`}
          style={strong}
        >
          <FaChevronRight
            aria-hidden="true"
            className={`mr-2 h-3 w-3 motion-safe:transition-transform ${moreOpen ? "rotate-90" : ""}`}
          />
          More settings
        </summary>
        <p className="text-sm" style={muted}>
          Already set to {DEFAULTS.savingsSharePct}% savings, {DEFAULTS.emergencyMonths} months of
          emergency money and a {DEFAULTS.shortTermSharePct}/{100 - DEFAULTS.shortTermSharePct}{" "}
          split between the pots. Change them only if you want to.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Savings share of salary (%)"
            name="savingsPct"
            value={savingsPct}
            onChange={setSavingsPct}
            inputMode="decimal"
            maxLength={3}
            error={errorFor("savingsPct")}
          />
          <TextField
            label="Emergency fund target (months of living costs)"
            name="months"
            value={months}
            onChange={setMonths}
            inputMode="decimal"
            maxLength={2}
            hint="Once reached, the savings share goes to investing."
            error={errorFor("months")}
          />
          <TextField
            label="Short-term share of investing (%)"
            name="shortPct"
            value={shortPct}
            onChange={setShortPct}
            inputMode="decimal"
            maxLength={3}
            hint="The rest goes to the long-term pot."
            error={errorFor("shortPct")}
          />
          <TextField
            label="Client money: share to the Emergency fund (%)"
            name="clientPct"
            value={clientPct}
            onChange={setClientPct}
            inputMode="decimal"
            maxLength={3}
            hint="Client money not pointed at a fund fills rent first, then this share goes to the Emergency fund until it's full, and the rest to investing."
            error={errorFor("clientPct")}
          />
        </div>
      </details>
      {onCancel ? (
        // Opened in a side drawer: Cancel and Save stay in view at the bottom
        // as the long form scrolls, like the Move money drawer's. A refusal
        // that focuses no field shows here too, so it can't be off screen.
        <div className="fin-drawer-actions">
          <FormError message={error} />
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : (
        <>
          <FormError message={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
