// The plan drawer: set up the monthly money plan, or change it. The salary,
// the month it starts and its pots (each with an amount, a role, where it
// sits, a fund, a target, a due date and how often it repeats). Save stays
// unavailable until the pots add up to the salary exactly. Saving the current
// plan replaces it; choosing another month saves a new plan from that month
// and keeps the old one. A saved plan can be deleted, after a confirm.
import { useId, useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuCheck, LuPlus, LuTrash2 } from "react-icons/lu";
import type {
  FinanceData,
  MoneyPlan,
  MoneyPlanInput,
  MoneyPot,
  PotLocation,
  PotRole,
} from "@/types/finance";
import { today as todayOf } from "@/utils/finance/ledger";
import { STARTER_POTS, activeMoneyPlan } from "@/utils/finance/moneyPlan";
import { salaryFor } from "@/utils/finance/plan";
import { useConfirm } from "../../../ConfirmContext";
import { DetailDrawer } from "../../../shell/DetailDrawer";
import { useDash } from "../../../shell/DashContext";
import type { FinanceState } from "../useFinance";
import {
  Button,
  DateField,
  FormError,
  MoneyField,
  MonthField,
  Select,
  TextField,
  cedis,
  focusField,
  inputToMinor,
  minorToInput,
  useFocusAfterRender,
  useFocusFirstField,
  useTheme,
} from "../ui";
import { LOCATION_LABEL } from "./PlanView";
import { longMonth, planMonthOf } from "./planMonth";

/** The most pots a plan holds; the server refuses more. */
export const MAX_POTS = 30;

/** The most funds a plan pays into: a payday takes at most 12 deposits. The server refuses more. */
export const MAX_PLAN_FUNDS = 12;

/** What the server falls back to as well, for a plan saved for the first time. */
const DEFAULT_RAISE: MoneyPlan["raiseRule"] = { savingsPct: 50, livingPct: 30, personalPct: 20 };
const DEFAULT_GIG: MoneyPlan["gigRule"] = { investPct: 50 };

const ROLE_OPTIONS: { value: PotRole; label: string }[] = [
  { value: "rent", label: "Rent" },
  { value: "emergency", label: "Emergency" },
  { value: "bills", label: "Bills" },
  { value: "transport", label: "Transport" },
  { value: "upkeep", label: "Upkeep" },
  { value: "personal", label: "For you" },
  { value: "goal", label: "Saving for something" },
  { value: "invest", label: "Investing" },
];

const LOCATION_OPTIONS = (Object.keys(LOCATION_LABEL) as PotLocation[]).map((value) => ({
  value,
  label: LOCATION_LABEL[value],
}));

const REPEAT_OPTIONS = Array.from({ length: 25 }, (_, n) => ({
  value: String(n),
  label: n === 0 ? "Doesn't repeat" : n === 1 ? "Every month" : `Every ${n} months`,
}));

/** A pot as typed: amounts as text, and the saved id ("" for a new pot). */
interface Row {
  key: number;
  id: string;
  name: string;
  amount: string;
  role: PotRole;
  location: PotLocation;
  fundId: string;
  target: string;
  dueDate: string;
  everyMonths: number;
}

/** A pot id from its name, as the server allows: a-z, 0-9 and dashes, up to 40. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 40)
    .replace(/-+$/, "") || "pot";

/**
 * Saved pots keep their ids; a new one gets its name's, made unique in the
 * plan and never one a pot the plan opened with had (`openedIds`).
 */
function potIds(rows: Row[], openedIds: string[]): string[] {
  const taken = new Set([...openedIds, ...rows.filter((r) => r.id).map((r) => r.id)]);
  return rows.map((r) => {
    if (r.id) return r.id;
    const base = slug(r.name);
    let id = base;
    for (let n = 2; taken.has(id); n++) {
      const suffix = `-${n}`;
      id = `${base.slice(0, 40 - suffix.length).replace(/-+$/, "")}${suffix}`;
    }
    taken.add(id);
    return id;
  });
}

/**
 * The starter pots for a new plan, with Rent paying into the profile's rent
 * fund and Emergency money into the one emergency fund, when there is one.
 */
function starterPots(data: FinanceData): MoneyPot[] {
  const active = data.funds.filter((f) => !f.archived);
  const rentFundId = data.profile?.rentFundId ?? "";
  const rent = active.some((f) => f.id === rentFundId) ? rentFundId : "";
  const emergency = active.filter((f) => f.group === "emergency");
  const fundFor: Partial<Record<PotRole, string>> = {
    rent,
    emergency: emergency.length === 1 ? emergency[0].id : "",
  };
  return STARTER_POTS.map((p) => ({ ...p, fundId: fundFor[p.role] ?? p.fundId }));
}

export function PlanDrawer({
  state,
  open,
  onClose,
}: {
  state: FinanceState;
  open: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const plan = activeMoneyPlan(state.data.moneyPlans ?? [], planMonthOf(state.data, todayOf()));
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      theme={theme}
      size="wide"
      title={plan ? "Edit plan" : "Set up your monthly plan"}
      subtitle={plan ? `From ${longMonth(plan.startsOn)}` : undefined}
    >
      {open && <PlanForm state={state} plan={plan} onDone={onClose} />}
    </DetailDrawer>
  );
}

function PlanForm({
  state,
  plan: openedPlan,
  onDone,
}: {
  state: FinanceState;
  plan: MoneyPlan | null;
  onDone: () => void;
}) {
  const { toast } = useDash();
  const confirm = useConfirm();
  const formId = useId();
  const limitId = useId();
  const leftId = useId();
  // The plan as it was when the drawer opened; a reload while it is open
  // doesn't reset what she typed, and the server refuses the save if it changed.
  const [plan] = useState(openedPlan);
  const [startsOn, setStartsOn] = useState(
    () => plan?.startsOn ?? planMonthOf(state.data, todayOf()),
  );
  const [salary, setSalary] = useState(() => {
    if (plan) return minorToInput(plan.salaryMinor);
    const profile = state.data.profile;
    return profile ? minorToInput(salaryFor(profile, startsOn)) : "";
  });
  const nextKey = useRef(0);
  const toRow = (pot: MoneyPot): Row => ({
    key: nextKey.current++,
    id: pot.id,
    name: pot.name,
    amount: minorToInput(pot.monthlyMinor),
    role: pot.role,
    location: pot.location,
    // An archived fund stays linked (it is offered as archived); a missing one doesn't.
    fundId: state.data.funds.some((f) => f.id === pot.fundId) ? pot.fundId : "",
    target: minorToInput(pot.targetMinor),
    dueDate: pot.dueDate,
    everyMonths: pot.everyMonths,
  });
  const [rows, setRows] = useState<Row[]>(() => (plan?.pots ?? starterPots(state.data)).map(toRow));
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useFocusFirstField<HTMLFormElement>();
  const focusLater = useFocusAfterRender();
  const errorFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);

  const salaryMinor = inputToMinor(salary) ?? 0;
  const placedMinor = rows.reduce((sum, r) => sum + (inputToMinor(r.amount) ?? 0), 0);
  const leftMinor = salaryMinor - placedMinor;
  // Another month than the plan's own saves a new plan from it, keeping this one.
  const asNew = !plan || startsOn !== plan.startsOn;
  const submitLabel =
    plan && asNew ? `Save as a new plan from ${longMonth(startsOn)}` : "Save plan";
  const fundCount = new Set(rows.map((r) => r.fundId).filter(Boolean)).size;
  const tooManyFunds = fundCount > MAX_PLAN_FUNDS;
  const unavailable = saving || leftMinor !== 0 || tooManyFunds;

  const fundName = (id: string) => state.data.funds.find((f) => f.id === id)?.name ?? "";
  const activeOptions = [
    { value: "", label: "No fund" },
    ...state.activeFunds.map((f) => ({ value: f.id, label: f.name })),
  ];
  // A pot already paying into an archived fund keeps it as a choice.
  const fundOptions = (row: Row) => {
    const archived = state.data.funds.find((f) => f.id === row.fundId && f.archived);
    return archived
      ? [...activeOptions, { value: archived.id, label: `${archived.name} (archived)` }]
      : activeOptions;
  };
  // The rent goal (Pots and the rent card) follows the profile's rent fund.
  const profileRentFundId = state.data.profile?.rentFundId ?? "";
  const rentNote = (row: Row) =>
    row.role === "rent" && profileRentFundId && row.fundId !== profileRentFundId
      ? `Rent pays into ${fundName(row.fundId) || "no fund"}, but the rent goal uses ${
          fundName(profileRentFundId) || "a fund that no longer exists"
        }.`
      : null;
  const potName = (row: Row, i: number) => row.name.trim() || `Pot ${i + 1}`;

  const update = (key: number, change: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
    // A refused field's message goes once that pot changes, and so does a
    // refusal of the whole plan, which may no longer hold.
    if (fieldError?.field.startsWith(`pot-${key}-`)) setFieldError(null);
    setError(null);
  };

  const inRow = (key: number, act: string) => () =>
    formRef.current?.querySelector<HTMLElement>(`[data-pot="${key}"] [data-act="${act}"]`);

  function addPot() {
    if (rows.length >= MAX_POTS) return;
    const row = toRow({ ...STARTER_POTS[0], id: "", name: "", role: "upkeep", location: "bank" });
    setRows((rs) => [...rs, row]);
    setError(null);
    focusLater(() => {
      const field = formRef.current?.elements.namedItem(`pot-${row.key}-name`);
      return field instanceof HTMLElement ? field : null;
    });
  }

  function move(index: number, by: -1 | 1, act: "up" | "down") {
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    const key = rows[index].key;
    setRows((rs) => {
      const next = [...rs];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    // The row moved in the page; its button keeps focus.
    focusLater(inRow(key, act));
  }

  function remove(index: number) {
    if (rows.length <= 1) return;
    const after = rows[index + 1] ?? rows[index - 1];
    setRows((rs) => rs.filter((_, i) => i !== index));
    setError(null);
    focusLater(inRow(after.key, "remove"));
  }

  const refuse = (message: string, field: string) => {
    setError(null);
    setFieldError({ field, message });
    focusField(formRef.current, field);
  };

  /** Shows the first thing stopping a save, and says whether there was one. */
  function refused(): boolean {
    const parsedSalary = inputToMinor(salary);
    if (parsedSalary === null) {
      refuse("Amounts must be numbers like 300 or 1,250.50.", "salary");
      return true;
    }
    if (!parsedSalary) {
      refuse("Enter the salary, more than zero.", "salary");
      return true;
    }
    for (const r of rows) {
      const field = !r.name.trim()
        ? { message: "Name the pot.", name: `pot-${r.key}-name` }
        : inputToMinor(r.amount) === null
          ? {
              message: "Amounts must be numbers like 300 or 1,250.50.",
              name: `pot-${r.key}-amount`,
            }
          : inputToMinor(r.target) === null
            ? {
                message: "Amounts must be numbers like 300 or 1,250.50.",
                name: `pot-${r.key}-target`,
              }
            : null;
      if (field) {
        refuse(field.message, field.name);
        return true;
      }
    }
    setFieldError(null);
    const why =
      leftMinor !== 0
        ? "The pots must add up to the salary to save."
        : tooManyFunds
          ? `A plan can pay into at most ${MAX_PLAN_FUNDS} funds.`
          : asNew && (state.data.moneyPlans ?? []).some((p) => p.startsOn === startsOn)
            ? `There is already a plan from ${longMonth(startsOn)}.`
            : null;
    setError(why);
    return why !== null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || refused()) return;
    const parsedSalary = inputToMinor(salary) ?? 0;

    const ids = potIds(
      rows,
      (plan?.pots ?? []).map((p) => p.id),
    );
    const pots: MoneyPot[] = rows.map((r, i) => ({
      id: ids[i],
      name: r.name.trim(),
      role: r.role,
      monthlyMinor: inputToMinor(r.amount) ?? 0,
      location: r.location,
      fundId: r.fundId,
      targetMinor: inputToMinor(r.target) ?? 0,
      dueDate: r.dueDate,
      everyMonths: r.everyMonths,
    }));
    const input: MoneyPlanInput = {
      startsOn,
      salaryMinor: parsedSalary,
      pots,
      raiseRule: plan?.raiseRule ?? DEFAULT_RAISE,
      gigRule: plan?.gigRule ?? DEFAULT_GIG,
      ...(asNew ? { expectNew: true as const } : { expectedUpdatedAt: plan?.updatedAt }),
    };
    setSaving(true);
    setError(null);
    try {
      await state.saveMoneyPlan(input);
      toast.success(
        plan && asNew ? `Saved a new plan from ${longMonth(startsOn)}` : "Saved your monthly plan",
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the plan.");
      setSaving(false);
    }
  }

  async function removePlan() {
    if (!plan || saving) return;
    const from = longMonth(plan.startsOn);
    const ok = await confirm({
      message: `Delete the plan from ${from}?`,
      description: "Payday goes back to how it worked before, unless an earlier plan takes over.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setSaving(true);
    setError(null);
    try {
      await state.deleteMoneyPlan(plan.id);
      toast.success(`Deleted the plan from ${from}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the plan.");
      setSaving(false);
    }
  }

  return (
    <form
      id={formId}
      ref={formRef}
      onSubmit={submit}
      className="fin-plan-form"
      aria-label={plan ? "Edit plan" : "Set up your monthly plan"}
      noValidate
    >
      <div className="fin-plan-form-top">
        <MoneyField
          label="Salary (GH₵)"
          name="salary"
          value={salary}
          onChange={(value) => {
            setSalary(value);
            setError(null);
            if (fieldError?.field === "salary") setFieldError(null);
          }}
          error={errorFor("salary")}
          required
        />
        <MonthField
          label="Starts in"
          value={startsOn}
          onChange={(value) => {
            setStartsOn(value);
            setError(null);
          }}
        />
      </div>

      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol className="fin-plan-rows" role="list" aria-label="Pots">
        {rows.map((row, i) => {
          const name = potName(row, i);
          const field = (part: string) => `pot-${row.key}-${part}`;
          return (
            <li key={row.key} className="fin-plan-row" data-pot={row.key}>
              <div className="fin-plan-row-head">
                <TextField
                  label="Name"
                  srLabel={`Pot ${i + 1} name`}
                  name={field("name")}
                  value={row.name}
                  onChange={(v) => update(row.key, { name: v })}
                  maxLength={60}
                  error={errorFor(field("name"))}
                  required
                />
                <div className="fin-plan-row-tools">
                  <IconButton
                    act="up"
                    label={`Move ${name} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1, "up")}
                    icon={<LuArrowUp aria-hidden="true" />}
                  />
                  <IconButton
                    act="down"
                    label={`Move ${name} down`}
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1, "down")}
                    icon={<LuArrowDown aria-hidden="true" />}
                  />
                  <IconButton
                    act="remove"
                    label={`Remove ${name}`}
                    disabled={rows.length <= 1}
                    onClick={() => remove(i)}
                    icon={<LuTrash2 aria-hidden="true" />}
                  />
                </div>
              </div>
              <div className="fin-plan-row-fields">
                <MoneyField
                  label="Amount (GH₵)"
                  srLabel={`${name} amount (GH₵)`}
                  name={field("amount")}
                  value={row.amount}
                  onChange={(v) => update(row.key, { amount: v })}
                  error={errorFor(field("amount"))}
                />
                <Select
                  label="Role"
                  srLabel={`${name} role`}
                  value={row.role}
                  options={ROLE_OPTIONS}
                  onChange={(v) => update(row.key, { role: v })}
                />
                <Select
                  label="Where it sits"
                  srLabel={`${name} where it sits`}
                  value={row.location}
                  options={LOCATION_OPTIONS}
                  onChange={(v) => update(row.key, { location: v })}
                />
                <Select
                  label="Fund"
                  srLabel={`${name} fund`}
                  value={row.fundId}
                  options={fundOptions(row)}
                  onChange={(v) => update(row.key, { fundId: v })}
                />
                <MoneyField
                  label="Target (GH₵)"
                  srLabel={`${name} target (GH₵)`}
                  name={field("target")}
                  value={row.target}
                  onChange={(v) => update(row.key, { target: v })}
                  error={errorFor(field("target"))}
                />
                <DateField
                  label="Due date"
                  srLabel={`${name} due date`}
                  value={row.dueDate}
                  onChange={(v) => update(row.key, { dueDate: v })}
                />
                <Select
                  label="Repeats"
                  srLabel={`${name} repeats`}
                  value={String(row.everyMonths)}
                  options={REPEAT_OPTIONS}
                  onChange={(v) => update(row.key, { everyMonths: Number(v) })}
                />
              </div>
              {row.role === "rent" && profileRentFundId && (
                <p className="cw-meta fin-plan-row-note" aria-live="polite">
                  {rentNote(row)}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <div className="fin-paid-actions">
        <button
          type="button"
          className="rd-btn rd-btn-secondary cw-btn"
          aria-disabled={rows.length >= MAX_POTS || undefined}
          onClick={addPot}
        >
          <LuPlus aria-hidden="true" />
          Add pot
        </button>
      </div>

      <div className="fin-plan-form-foot">
        <p id={leftId} className="fin-plan-left" aria-live="polite">
          {leftMinor === 0
            ? "All placed"
            : leftMinor > 0
              ? `Left to place ${cedis(leftMinor)}`
              : `${cedis(-leftMinor)} more than the salary`}
        </p>
        <p id={limitId} className="fin-plan-left" aria-live="polite">
          {tooManyFunds ? `A plan can pay into at most ${MAX_PLAN_FUNDS} funds.` : ""}
        </p>
        <FormError message={error} />
        <div className="fin-money-actions">
          {plan && (
            <Button variant="quiet" disabled={saving} onClick={() => void removePlan()}>
              Delete this plan
            </Button>
          )}
          <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onDone}>
            Cancel
          </button>
          <button
            type="submit"
            className="rd-btn rd-btn-primary cw-btn"
            aria-disabled={unavailable || undefined}
            aria-describedby={[leftId, tooManyFunds ? limitId : ""].filter(Boolean).join(" ")}
            onClick={(e) => {
              // Stays focusable while unavailable; a press says what's in the way.
              if (!unavailable) return;
              e.preventDefault();
              if (!saving) refused();
            }}
          >
            <LuCheck aria-hidden="true" />
            {saving ? "Saving…" : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}

function IconButton({
  act,
  label,
  disabled,
  onClick,
  icon,
}: {
  act: string;
  label: string;
  disabled: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="fin-quiet"
      data-act={act}
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {icon}
    </button>
  );
}
