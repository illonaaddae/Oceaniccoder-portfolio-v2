// Plan: the monthly money plan for the next payday. Its four figures, a card
// per pot (where it sits, its balance, when it is due and whether it is on
// track) and the payday checklist. With no plan yet, a way to set one up.
import { useId, useMemo, type ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuBriefcase,
  LuBus,
  LuHeart,
  LuHouse,
  LuListChecks,
  LuPencil,
  LuPiggyBank,
  LuReceipt,
  LuShield,
  LuShoppingBag,
  LuTarget,
  LuTrendingUp,
  LuWallet,
  LuChartPie,
} from "react-icons/lu";
import type { MoneyPot, PotLocation, PotRole } from "@/types/finance";
import { currentMonth, today as todayOf } from "@/utils/finance/ledger";
import {
  activeMoneyPlan,
  paydayChecklist,
  planSummary,
  potStatus,
  type ChecklistItem,
} from "@/utils/finance/moneyPlan";
import { nextPaydayMonth, paydayPlan } from "@/utils/finance/plan";
import { Kpi, KpiRow } from "../../shared/listKit";
import { dayLabel } from "../PlanCards";
import type { FinanceState } from "../useFinance";
import { ProgressBar, cedis } from "../ui";

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

export const LOCATION_LABEL: Record<PotLocation, string> = {
  achieve: "Achieve",
  bank: "Bank",
  cash: "Cash",
  momo: "MoMo",
};

const ROLE_ICON: Record<PotRole, IconType> = {
  rent: LuHouse,
  emergency: LuShield,
  bills: LuReceipt,
  transport: LuBus,
  upkeep: LuShoppingBag,
  personal: LuHeart,
  goal: LuTarget,
  invest: LuTrendingUp,
};

const GROUPS = [
  { key: "move", label: "Move" },
  { key: "withdraw", label: "Withdraw in cash" },
  { key: "leave", label: "Leave in bank or MoMo" },
] as const;

/** A panel heading: the icon chip, then the title. */
function PanelHead({
  id,
  icon: Icon,
  title,
  children,
}: {
  id: string;
  icon: IconType;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="ov-ph fin-plan-ph">
      <span className="ov-chip" aria-hidden="true">
        <Icon />
      </span>
      <h2 id={id} className="ov-ph-title">
        {title}
      </h2>
      {children}
    </div>
  );
}

function PotCard({ pot, status }: { pot: MoneyPot; status: ReturnType<typeof potStatus> }) {
  const nameId = useId();
  const Icon = ROLE_ICON[pot.role];
  const { balanceMinor, nextDue, targetMinor, shortMinor } = status;
  const saved = balanceMinor ?? 0;
  const short = shortMinor > 0 && nextDue !== null;
  return (
    <li className="fin-plan-pot" aria-labelledby={nameId}>
      <div className="fin-plan-pot-head">
        <span className="ov-chip" aria-hidden="true">
          <Icon />
        </span>
        <h3 id={nameId} className="fin-plan-pot-name">
          {pot.name}
        </h3>
      </div>
      <dl className="fin-plan-figs">
        <div>
          <dt>Monthly</dt>
          <dd>{whole(pot.monthlyMinor)}</dd>
        </div>
        {balanceMinor !== null && (
          <div>
            <dt>Balance</dt>
            <dd>{whole(balanceMinor)}</dd>
          </div>
        )}
        {nextDue && (
          <div>
            <dt>{pot.role === "rent" ? "Renews" : "Next due"}</dt>
            <dd>{dayLabel(nextDue)}</dd>
          </div>
        )}
      </dl>
      {targetMinor > 0 && (
        <div className="fin-plan-progress">
          <ProgressBar
            value={saved / targetMinor}
            label={`${pot.name}: ${whole(saved)} of ${whole(targetMinor)}`}
          />
          <p className="cw-meta">of {whole(targetMinor)}</p>
        </div>
      )}
      {/* Named only when it holds more than where the pot sits. */}
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ul
        className="fin-plan-chips"
        role="list"
        aria-label={short ? `${pot.name} status` : undefined}
      >
        <li className="fin-pot-chip">{LOCATION_LABEL[pot.location]}</li>
        {short && nextDue && (
          <li className="fin-pot-chip" data-tone="warn">
            {`Short by ${whole(shortMinor)} by ${dayLabel(nextDue, { year: false })}`}
          </li>
        )}
      </ul>
    </li>
  );
}

function ChecklistGroup({ label, items }: { label: string; items: ChecklistItem[] }) {
  const headId = useId();
  return (
    <div className="fin-plan-group">
      <h3 id={headId} className="fin-plan-group-title">
        {label}
      </h3>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ul className="fin-plan-check" role="list" aria-labelledby={headId}>
        {items.map((item) => (
          <li key={item.potId}>
            <span className="fin-plan-check-name">{item.name}</span>
            <span className="fin-pot-chip">{LOCATION_LABEL[item.location]}</span>
            <span className="fin-plan-check-amount">{whole(item.amountMinor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlanView({
  state,
  onEdit,
  onRaise,
  onGig,
}: {
  state: FinanceState;
  /** Opens the plan drawer, to set the plan up or change it. */
  onEdit?: () => void;
  /** Opens the new salary drawer. */
  onRaise?: () => void;
  /** Opens the gig money drawer. */
  onGig?: () => void;
}) {
  const { data } = state;
  const profile = data.profile;
  const today = todayOf();
  const month = profile ? nextPaydayMonth(profile, today) : currentMonth();
  const plan = activeMoneyPlan(data.moneyPlans ?? [], month);

  const view = useMemo(() => {
    if (!plan) return null;
    // What payday pays each pot, after the month's changes and any cut to fit
    // the salary, so the checklist agrees with Now.
    const amounts = profile
      ? new Map(
          paydayPlan(data, profile, month, today)
            .lines.flatMap((l) => l.pots ?? [])
            .map((p) => [p.potId, p.amountMinor]),
        )
      : undefined;
    return {
      summary: planSummary(plan),
      pots: plan.pots.map((pot) => ({ pot, status: potStatus(pot, plan, data, today) })),
      checklist: paydayChecklist(plan, data, amounts),
    };
  }, [plan, data, profile, month, today]);

  if (!plan || !view) {
    return (
      <section className="ov-panel fin-card fin-plan-empty" aria-labelledby="fin-plan-empty-h">
        <PanelHead id="fin-plan-empty-h" icon={LuChartPie} title="No monthly plan yet" />
        <div className="fin-paid-actions">
          <button type="button" className="rd-btn rd-btn-primary cw-btn" onClick={onEdit}>
            <LuPencil aria-hidden="true" />
            Set up your monthly plan
          </button>
        </div>
      </section>
    );
  }

  const { summary, pots, checklist } = view;
  const unplaced = summary.unallocatedMinor !== 0;
  const groups = GROUPS.filter((g) => checklist[g.key].length > 0);

  return (
    <div className="fin-plan">
      {(onEdit || onRaise || onGig) && (
        <div className="fin-plan-actions">
          {onEdit && (
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onEdit}>
              <LuPencil aria-hidden="true" />
              Edit plan
            </button>
          )}
          {onRaise && (
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onRaise}>
              <LuTrendingUp aria-hidden="true" />
              New salary
            </button>
          )}
          {onGig && (
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onGig}>
              <LuBriefcase aria-hidden="true" />
              Gig money
            </button>
          )}
        </div>
      )}

      <KpiRow loading={false}>
        <Kpi icon={LuWallet} label="Salary" money>
          {cedis(summary.salaryMinor)}
        </Kpi>
        <Kpi icon={LuPiggyBank} label="Saved" money>
          {cedis(summary.savedMinor)}
        </Kpi>
        <Kpi icon={LuReceipt} label="Costs" money>
          {cedis(summary.costsMinor)}
        </Kpi>
        <Kpi
          icon={LuShield}
          label="Without a job"
          money
          tone={unplaced ? "danger" : undefined}
          sub={unplaced ? "Should be 0" : undefined}
        >
          {cedis(summary.unallocatedMinor)}
        </Kpi>
      </KpiRow>

      <section className="fin-plan-section" aria-labelledby="fin-plan-pots-h">
        <PanelHead id="fin-plan-pots-h" icon={LuChartPie} title="Pots" />
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ul className="fin-plan-pots" role="list" aria-labelledby="fin-plan-pots-h">
          {pots.map(({ pot, status }) => (
            <PotCard key={pot.id} pot={pot} status={status} />
          ))}
        </ul>
      </section>

      <section className="ov-panel fin-card" aria-labelledby="fin-plan-check-h">
        <PanelHead id="fin-plan-check-h" icon={LuListChecks} title="Payday checklist" />
        {groups.length === 0 ? (
          <p className="cw-meta">Nothing to move.</p>
        ) : (
          <div className="fin-plan-groups">
            {groups.map((g) => (
              <ChecklistGroup key={g.key} label={g.label} items={checklist[g.key]} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
