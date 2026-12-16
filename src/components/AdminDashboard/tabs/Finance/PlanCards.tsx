// The payday plan's pieces: the split's lines with this month's changes
// (rent top-up, bills, transport, upkeep, emergency savings, money set aside
// for goals, then the two investment pots), whether rent is on track for its
// renewal, the emergency fund in months of costs, and the plan's settings.
// Now shows the split; Pots shows rent and the emergency fund; Setup shows
// the settings.
import { useState } from "react";
import type { PlanOverrides } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { currentMonth } from "@/utils/finance/ledger";
import { salaryFor, type PaydayPlan, type PlanLine, type RentStatus } from "@/utils/finance/plan";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { ProfileForm } from "./ProfileForm";
import type { FinanceState } from "./useFinance";
import {
  Button,
  Card,
  DateField,
  FormError,
  MoneyField,
  ProgressBar,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  muted,
  strong,
  useFocusAfterRender,
  useFocusFirstField,
  useTheme,
} from "./ui";

/** "2026-12-25" → "25 Dec 2026"; `year: false` → "25 Dec". */
export function dayLabel(date: string, { year = true } = {}): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

const OVERRIDE_KEY: Partial<Record<PlanLine["key"], keyof PlanOverrides>> = {
  rent: "rentMinor",
  transport: "transportMinor",
  upkeep: "upkeepMinor",
  savings: "savingsMinor",
};

const changeButtonId = (key: string) => `plan-change-${key}`;

const failedTone = {
  background: "var(--status-failed-bg)",
  color: "var(--status-failed-text)",
  borderColor: "var(--status-failed-border)",
};

function LineForm({
  line,
  month,
  overrides,
  state,
  onDone,
}: {
  line: PlanLine;
  month: string;
  overrides: PlanOverrides;
  state: FinanceState;
  onDone: () => void;
}) {
  const field = OVERRIDE_KEY[line.key]!;
  // A changed line that was cut to fit opens on the amount she set, so
  // saving it again doesn't quietly lower her change.
  const [amount, setAmount] = useState(minorToInput(overrides[field] ?? line.amountMinor));
  const [error, setError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();

  async function save(next: PlanOverrides, message: string) {
    if (saving) return;
    setSaving(true);
    setError(null);
    setAmountError(null);
    try {
      await state.mutate((version) =>
        financeApi.savePlanMonth({ month, overrides: next }, version),
      );
      state.announce(message);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the change.");
      setSaving(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null) {
      setAmountError("Amounts must be numbers like 400 or 1,200.50.");
      formRef.current?.querySelector("input")?.focus();
      return;
    }
    void save({ ...overrides, [field]: amountMinor }, `${line.label} set to ${cedis(amountMinor)}`);
  }

  function backToSuggested() {
    const next = { ...overrides };
    delete next[field];
    void save(next, `${line.label} back to the suggested ${cedis(line.suggestedMinor)}`);
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-2 space-y-3"
      aria-label={`Change ${line.label}`}
    >
      <MoneyField
        label={`${line.label} this payday (GH₵)`}
        value={amount}
        onChange={setAmount}
        hint={`Suggested: ${cedis(line.suggestedMinor)}`}
        error={amountError}
      />
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        {line.overridden && (
          <Button onClick={backToSuggested} disabled={saving}>
            Back to suggested
          </Button>
        )}
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function LineRow({
  line,
  note,
  editable,
  open,
  onToggle,
  children,
}: {
  line: PlanLine;
  note?: string;
  editable: boolean;
  open: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}) {
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium" style={strong}>
            {line.label}
          </p>
          {(note || line.overridden || line.reducedFromMinor !== null) && (
            <p className="text-xs" style={muted}>
              {[
                note,
                line.overridden && `changed; suggested ${cedis(line.suggestedMinor)}`,
                line.reducedFromMinor !== null &&
                  `cut from ${cedis(line.reducedFromMinor)} to fit the salary`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-semibold tabular-nums" style={strong}>
            {cedis(line.amountMinor)}
          </span>
          {/* The same width on every row, so the amounts line up. */}
          <div className="flex w-[4.5rem] justify-end">
            {editable && !open && (
              <Button
                id={changeButtonId(line.key)}
                variant="quiet"
                onClick={onToggle}
                label={`Change ${line.label}`}
              >
                Change
              </Button>
            )}
          </div>
        </div>
      </div>
      {children}
    </li>
  );
}

/** One decimal, without a trailing ".0": 1, 1.5. */
export const months = (n: number) =>
  `${Number.isInteger(n) ? n : n.toFixed(1)} month${n === 1 ? "" : "s"}`;

/** The emergency fund in months of costs, with the first month as the first step. */
export function EmergencyCard({
  plan,
  hasFund,
  goalMonths,
}: {
  plan: PaydayPlan;
  hasFund: boolean;
  goalMonths: number;
}) {
  const { balanceMinor, targetMinor, monthlyCostsMinor, monthsCovered } = plan.emergency;
  return (
    <Card title="Emergency cover">
      {!hasFund ? (
        <p className="text-sm" style={muted}>
          Add an Emergency fund below, and the plan saves into it.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-lg font-semibold tabular-nums" style={strong}>
            {`${months(monthsCovered)} of costs covered`}
          </p>
          <ProgressBar
            value={targetMinor > 0 ? balanceMinor / targetMinor : 0}
            label="Emergency fund goal"
          />
          {monthsCovered < 1 && monthlyCostsMinor > 0 && (
            <p className="text-sm font-medium" style={strong}>
              {`First step: 1 month (${cedis(monthlyCostsMinor)}). ${cedis(monthlyCostsMinor - balanceMinor)} to go.`}
            </p>
          )}
          <p className="text-xs" style={muted}>
            {`Your goal is ${months(goalMonths)}: ${cedis(targetMinor)}. A month of rent, bills, transport and upkeep costs ${cedis(monthlyCostsMinor)}.`}
          </p>
        </div>
      )}
    </Card>
  );
}

const RENT_PAID_TOGGLE = "rent-paid-toggle";

/**
 * Rent paid from the rent fund. The renewal moves a year ahead and next
 * year's rent becomes the target, so the plan starts saving for it.
 */
function RentPaidForm({
  rent,
  state,
  today,
  onDone,
}: {
  rent: RentStatus;
  state: FinanceState;
  today: string;
  onDone: () => void;
}) {
  const fund = state.data.funds.find((f) => f.id === rent.fundId);
  const renewsOn = rent.renewsOn ?? today;
  const [amount, setAmount] = useState(
    minorToInput(Math.min(rent.targetMinor, Math.max(0, rent.balanceMinor))),
  );
  const [date, setDate] = useState(renewsOn < today ? renewsOn : today);
  const [next, setNext] = useState(minorToInput(rent.targetMinor));
  const [openedAt] = useState(fund?.updatedAt ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);
  // Shown on the field it is about, so it is read with it.
  const refuse = (message: string, field: string) => {
    setError(null);
    setFieldError({ field, message });
    focusField(formRef.current, field);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const amountMinor = inputToMinor(amount);
    if (amountMinor === null)
      return refuse("Amounts must be numbers like 10800 or 10,800.", "paid");
    if (!amountMinor) return refuse("Enter the rent you paid.", "paid");
    const nextTargetMinor = inputToMinor(next);
    if (nextTargetMinor === null)
      return refuse("Amounts must be numbers like 10800 or 10,800.", "next");
    if (!nextTargetMinor) return refuse("Enter next year's rent.", "next");
    setSaving(true);
    setError(null);
    setFieldError(null);
    try {
      const saved = await state.mutate((version) =>
        financeApi.payRent(
          { amountMinor, date, nextTargetMinor, expectedUpdatedAt: openedAt },
          version,
        ),
      );
      state.announce(`Rent recorded. Next renewal ${dayLabel(saved.fund.targetDate)}.`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record it.");
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-3" aria-label="Record rent paid">
      <MoneyField
        label="Paid from the Rent fund (GH₵)"
        name="paid"
        value={amount}
        onChange={setAmount}
        required
        error={errorFor("paid")}
      />
      <DateField label="Paid on" value={date} onChange={setDate} required />
      <MoneyField
        label="Next year's rent (GH₵)"
        name="next"
        value={next}
        onChange={setNext}
        required
        hint="Rent can rise. Check the new amount."
        error={errorFor("next")}
      />
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving…" : "Record it"}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/** Whether the Record rent paid form is open, kept by PlanView: saving can change the card's layout. */
interface RentPaidToggle {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** "Record rent paid", or its form while it is open. */
function RentPaid({
  rent,
  state,
  today,
  toggle,
}: {
  rent: RentStatus;
  state: FinanceState;
  today: string;
  toggle: RentPaidToggle;
}) {
  if (toggle.open)
    return (
      <RentPaidForm rent={rent} state={state} today={today} onDone={() => toggle.setOpen(false)} />
    );
  return (
    <div className="w-fit">
      <Button id={RENT_PAID_TOGGLE} onClick={() => toggle.setOpen(true)}>
        Record rent paid
      </Button>
    </div>
  );
}

function RentCard({
  rent,
  lineShortMinor,
  state,
  today,
  toggle,
}: {
  rent: RentStatus | null;
  lineShortMinor: number;
  state: FinanceState;
  today: string;
  toggle: RentPaidToggle;
}) {
  if (!rent)
    return (
      <Card title="Rent renewal">
        <p className="text-sm" style={muted}>
          Choose your rent fund in Plan settings to track the renewal.
        </p>
      </Card>
    );
  // With both a target and a date, setup is needed only because the date has passed.
  if (rent.needsSetup && rent.renewsOn && rent.targetMinor > 0)
    return (
      <Card title="Rent renewal">
        <div className="space-y-3">
          <p className="text-sm font-semibold" style={strong}>
            Rent was due on {dayLabel(rent.renewsOn)}. Record it as paid.
          </p>
          <RentPaid rent={rent} state={state} today={today} toggle={toggle} />
        </div>
      </Card>
    );
  if (rent.needsSetup)
    return (
      <Card title="Rent renewal">
        <p className="text-sm" style={muted}>
          Give the rent fund a target and a renewal date below.
        </p>
      </Card>
    );
  const covered = rent.balanceMinor + rent.countedExpectedMinor;
  const lateTotal = rent.late.reduce((a, e) => a + e.amountMinor, 0);
  return (
    <Card title="Rent renewal">
      <div className="space-y-3">
        <p className="text-sm" style={muted}>
          <span className="font-semibold" style={strong}>
            {cedis(rent.targetMinor)}
          </span>{" "}
          renews on {dayLabel(rent.renewsOn!)}
        </p>
        <ProgressBar
          value={rent.targetMinor ? covered / rent.targetMinor : 0}
          label="Rent covered so far, counting expected money"
        />
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt style={muted}>Saved</dt>
          <dd className="text-right tabular-nums" style={strong}>
            {cedis(rent.balanceMinor)}
          </dd>
          <dt style={muted}>Expected</dt>
          <dd className="text-right tabular-nums" style={strong}>
            {cedis(rent.countedExpectedMinor)}
          </dd>
          <dt style={muted}>Still needed</dt>
          <dd className="text-right tabular-nums" style={strong}>
            {cedis(rent.stillNeededMinor)}
          </dd>
        </dl>
        {rent.stillNeededMinor === 0 ? (
          <p className="text-sm font-semibold" style={strong}>
            {rent.late.length > 0 ? "Covered if the late money arrives." : "Rent is covered."}
          </p>
        ) : rent.paydaysLeft > 0 ? (
          <p className="text-sm font-semibold" style={strong}>
            {cedis(rent.perPaydayMinor)} from each of the next {rent.paydaysLeft}{" "}
            {rent.paydaysLeft === 1 ? "payday" : "paydays"}
          </p>
        ) : (
          <p className="text-sm font-semibold" style={strong}>
            {cedis(rent.stillNeededMinor)} is needed now: no payday is left before renewal.
          </p>
        )}
        {rent.atRisk && (
          <div className="space-y-1 rounded-lg border p-3 text-sm" style={failedTone}>
            <p className="font-semibold">Rent is at risk.</p>
            {rent.late.map((e) => (
              <p key={e.id}>
                {e.source} ({cedis(e.amountMinor)}) was due {dayLabel(e.expectedDate)} and
                hasn&apos;t arrived.
              </p>
            ))}
            {lateTotal > 0 && (
              <p>
                {cedis(rent.perPaydayWithoutLateMinor)}{" "}
                {rent.paydaysLeft > 0 ? "from each payday" : "is needed now"} if{" "}
                {rent.late.length === 1 ? "it doesn't" : "they don't"} come.
              </p>
            )}
            {lineShortMinor > 0 && (
              <p>This payday&apos;s rent top-up is {cedis(lineShortMinor)} less than rent needs.</p>
            )}
            {lateTotal === 0 && lineShortMinor === 0 && rent.paydaysLeft > 0 && (
              <p>The top-up is more than your salary leaves after transport and upkeep.</p>
            )}
          </div>
        )}
        <RentPaid rent={rent} state={state} today={today} toggle={toggle} />
      </div>
    </Card>
  );
}

/** Rent and its renewal, with Record rent paid; Pots shows it. */
export function RentSection({
  state,
  plan,
  today,
}: {
  state: FinanceState;
  plan: PaydayPlan;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const focusAfter = useFocusAfterRender();
  return (
    <RentCard
      rent={plan.rent}
      lineShortMinor={plan.rentLineShortMinor}
      state={state}
      today={today}
      toggle={{
        open,
        setOpen: (next) => {
          setOpen(next);
          if (!next) focusAfter(() => document.getElementById(RENT_PAID_TOGGLE));
        },
      }}
    />
  );
}

/**
 * The split's lines for a payday, each with Change where this month's amount
 * can be changed; the goals set aside, then the two pots under Invest.
 */
export function SplitLines({
  state,
  plan,
  month,
}: {
  state: FinanceState;
  plan: PaydayPlan;
  month: string;
}) {
  const [editing, setEditing] = useState<PlanLine["key"] | null>(null);
  const focusAfter = useFocusAfterRender();
  const overrides = state.data.plans.find((p) => p.month === month)?.overrides ?? {};
  const starting = plan.basedOnMonths < 2 ? "starting figure" : undefined;
  const pots = plan.lines.filter((l) => l.key === "shortTerm" || l.key === "longTerm");
  const fixed = plan.lines.filter((l) => !pots.includes(l));
  const activeBills = (state.data.bills ?? []).filter((b) => !b.archived).length;
  const needs = ["rent", ...(activeBills > 0 ? ["bills"] : []), "transport", "upkeep"];
  const needsText = `${needs.slice(0, -1).join(", ")} and ${needs[needs.length - 1]}`;

  const closeLine = (key: PlanLine["key"]) => {
    setEditing(null);
    focusAfter(() => document.getElementById(changeButtonId(key)));
  };

  const savingsNote =
    plan.emergency.targetMinor > 0
      ? plan.emergency.balanceMinor >= plan.emergency.targetMinor
        ? "emergency fund full; this goes to investing"
        : `emergency fund ${cedis(plan.emergency.balanceMinor)} of ${cedis(plan.emergency.targetMinor)}`
      : undefined;

  const billsNote = [
    `${activeBills} bill${activeBills === 1 ? "" : "s"}, set under Setup`,
    starting && "keep them out of starting upkeep",
  ]
    .filter(Boolean)
    .join(" · ");
  const noteFor = (l: PlanLine): string | undefined =>
    ({ transport: starting, upkeep: starting, savings: savingsNote, bills: billsNote })[
      l.key as "transport" | "upkeep" | "savings" | "bills"
    ];

  const row = (line: PlanLine, note?: string) => (
    <LineRow
      key={line.key}
      line={line}
      note={note}
      editable={line.key in OVERRIDE_KEY}
      open={editing === line.key}
      onToggle={() => setEditing(line.key)}
    >
      {editing === line.key && (
        <LineForm
          line={line}
          month={month}
          overrides={overrides}
          state={state}
          onDone={() => closeLine(line.key)}
        />
      )}
    </LineRow>
  );

  return (
    <div>
      <ul className="divide-y divide-[var(--border-subtle)]" aria-label="The split">
        {fixed.map((l) =>
          l.key === "setAside" ? (
            <LineRow key={l.key} line={l} editable={false} open={false} onToggle={() => {}}>
              {/* Lined up with the amounts above, left of the Change column. */}
              <ul className="mt-1 space-y-0.5 pr-[5rem] text-sm" style={muted}>
                {(l.parts ?? []).map((p) => (
                  <li key={p.fundId} className="flex justify-between gap-3">
                    <span>{p.label}</span>
                    <span className="tabular-nums">{cedis(p.amountMinor)}</span>
                  </li>
                ))}
              </ul>
            </LineRow>
          ) : (
            row(l, noteFor(l))
          ),
        )}
      </ul>
      <h3
        className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-sm font-semibold"
        style={muted}
      >
        Invest
      </h3>
      <ul className="divide-y divide-[var(--border-subtle)]" aria-label="Invest">
        {pots.map((l) =>
          row(
            l,
            l.key === "shortTerm" ? "money you may need within about 2 years" : "5 years or more",
          ),
        )}
      </ul>
      {plan.shortfallMinor > 0 && (
        <p className="mt-3 rounded-lg border p-3 text-sm font-semibold" style={failedTone}>
          {`This salary is ${cedis(plan.shortfallMinor)} short of ${needsText}.`}
        </p>
      )}
    </div>
  );
}

/**
 * The first run: what she earns and when, and the funds the plan uses. This
 * card leaves the screen once the plan is saved, so a parent that stays can
 * pass `onSaved` to move focus itself.
 */
export function PlanSetup({ state, onSaved }: { state: FinanceState; onSaved?: () => void }) {
  const focusAfter = useFocusAfterRender();
  return (
    <Card title="Set up your payday plan">
      <ProfileForm
        state={state}
        onSaved={
          onSaved ??
          (() => focusAfter(() => document.querySelector<HTMLElement>("[data-finance-view]")))
        }
      />
    </Card>
  );
}

/**
 * The saved plan's facts, with Plan settings opening the form in a side
 * drawer like the dashboard's other forms. The drawer gives focus back to
 * the button as it closes, and a fresh form drops changes that weren't saved.
 */
export function PlanSettings({ state }: { state: FinanceState }) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const close = () => setOpen(false);
  const profile = state.data.profile;
  if (!profile) return <PlanSetup state={state} />;
  const salary = salaryFor(profile, currentMonth());
  const facts: [string, string][] = [
    ["Take-home salary", cedis(salary)],
    ["Payday", `Day ${profile.payday} of each month`],
    ["Into the emergency fund", `${profile.savingsSharePct}% of salary`],
    ["Emergency goal", months(profile.emergencyMonths)],
    ["Short-term share of investing", `${profile.shortTermSharePct}%`],
  ];
  return (
    <Card
      title="Payday plan"
      action={
        <Button opensDrawer onClick={() => setOpen(true)}>
          Plan settings
        </Button>
      }
    >
      <dl className="fin-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <DetailDrawer open={open} onClose={close} theme={theme} title="Plan settings">
        <ProfileForm state={state} onSaved={close} onCancel={close} />
      </DetailDrawer>
    </Card>
  );
}
