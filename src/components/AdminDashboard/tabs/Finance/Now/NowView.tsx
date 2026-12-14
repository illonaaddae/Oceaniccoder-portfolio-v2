// Now: Finance's first screen. One box to record money, this payday as a
// flow with "I got paid", four figures, what is coming up and what happened
// lately.
import { useMemo } from "react";
import {
  LuArrowLeftRight,
  LuBanknote,
  LuBus,
  LuLandmark,
  LuPiggyBank,
  LuReceipt,
  LuShieldCheck,
  LuShoppingBag,
  LuWallet,
  LuArrowUpFromLine,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import type { Txn } from "@/types/finance";
import { currentMonth, idsOf, today as todayOf } from "@/utils/finance/ledger";
import { paydayMonth } from "@/utils/finance/payday";
import { nextPaydayMonth, paydayPlan } from "@/utils/finance/plan";
import { planSpending, planStreak } from "@/utils/finance/planSpending";
import { Kpi, KpiRow } from "../../shared/listKit";
import { PlanSetup } from "../PlanCards";
import type { FinanceState } from "../useFinance";
import { Button, Card, cedis, monthLabel, useFocusAfterRender, usd } from "../ui";
import { PaydayPanel } from "./PaydayPanel";
import { QuickRecord } from "./QuickRecord";
import { comingUp } from "./comingUp";

export type GoTo = "pots" | "activity" | "comingIn" | "setup" | "activity-record";

const LATELY = 5;
const COMING = 5;

const dateParts = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return {
    day: String(d.getUTCDate()).padStart(2, "0"),
    month: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
  };
};

function whenLabel(date: string, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  const { day, month } = dateParts(date);
  return `${Number(day)} ${month}`;
}

function lately(t: Txn, fundName: (id: string) => string, transport: string) {
  const cat = t.category.trim().toLowerCase();
  switch (t.type) {
    case "income":
      return { icon: LuBanknote, title: t.note || t.category || "Money in", sign: "+" };
    case "expense":
      return {
        icon: cat === transport.toLowerCase() ? LuBus : LuShoppingBag,
        title: t.category || "Spending",
        sign: "−",
      };
    case "deposit":
      return { icon: LuPiggyBank, title: `Into ${fundName(t.fundId)}`, sign: "−" };
    case "withdrawal":
      return { icon: LuArrowUpFromLine, title: `Out of ${fundName(t.fundId)}`, sign: "+" };
    case "transfer":
      return {
        icon: LuArrowLeftRight,
        title: `${fundName(t.fundId)} → ${fundName(t.toFundId)}`,
        sign: "",
      };
    case "fund_spend":
      return { icon: LuReceipt, title: `Paid from ${fundName(t.fundId)}`, sign: "" };
    default:
      return { icon: LuLandmark, title: `Starting balance, ${fundName(t.fundId)}`, sign: "" };
  }
}

/** Months as a bare figure: 3, or 0.5. */
const monthCount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function NowView({ state, onGo }: { state: FinanceState; onGo: (to: GoTo) => void }) {
  const focusAfter = useFocusAfterRender();
  const today = todayOf();
  const month = currentMonth();
  const { data } = state;
  const profile = data.profile;
  const payMonth = profile ? paydayMonth(profile, data.txns, today) : null;

  const figures = useMemo(() => {
    const wealthIds = idsOf(data.funds, "wealth");
    const wealth = [...wealthIds].reduce((a, id) => a + (state.balances.get(id) ?? 0), 0);
    const hasEmergency = data.funds.some((f) => f.group === "emergency" && !f.archived);
    if (!profile) return { wealth, hasEmergency, emergency: null, spending: null, streak: 0 };
    const plan = paydayPlan(data, profile, nextPaydayMonth(profile, today), today);
    return {
      wealth,
      hasEmergency,
      emergency: plan.emergency,
      spending: planSpending(data, profile, month, today),
      streak: planStreak(data, profile, month, today),
    };
  }, [data, profile, month, today, state.balances]);

  const coming = useMemo(
    () => comingUp(data, profile, payMonth, today).slice(0, COMING),
    [data, profile, payMonth, today],
  );
  const recent = useMemo(
    () =>
      [...data.txns]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, LATELY),
    [data.txns],
  );
  const fundName = (id: string) => data.funds.find((f) => f.id === id)?.name ?? "a deleted fund";

  return (
    <div className="fin-now">
      <QuickRecord state={state} onMoreOptions={() => onGo("activity-record")} />

      {profile && payMonth ? (
        <PaydayPanel state={state} profile={profile} month={payMonth} today={today} />
      ) : (
        <PlanSetup
          state={state}
          onSaved={() =>
            focusAfter(() => document.querySelector<HTMLElement>("[data-finance-view]"))
          }
        />
      )}

      <KpiRow loading={false}>
        <Kpi icon={LuWallet} label="Cash on hand" money>
          {cedis(state.cash)}
        </Kpi>
        <Kpi
          icon={LuShieldCheck}
          label="Emergency months"
          sub={
            figures.emergency && figures.hasEmergency
              ? `Goal ${monthCount(profile!.emergencyMonths)}`
              : undefined
          }
        >
          {figures.emergency && figures.hasEmergency
            ? monthCount(figures.emergency.monthsCovered)
            : "No fund"}
        </Kpi>
        <Kpi
          icon={LuLandmark}
          label="Wealth"
          money
          sub={figures.streak > 0 ? `${figures.streak}-month streak` : undefined}
        >
          {cedis(figures.wealth)}
        </Kpi>
        <Kpi
          icon={LuReceipt}
          label={`Spent in ${monthLabel(month).split(" ")[0]}`}
          tone={
            figures.spending && figures.spending.spentMinor > figures.spending.plannedMinor
              ? "warn"
              : undefined
          }
          money
          sub={
            figures.spending && figures.spending.plannedMinor > 0
              ? `of ${cedis(figures.spending.plannedMinor)} for living`
              : undefined
          }
        >
          {cedis(figures.spending?.spentMinor ?? 0)}
        </Kpi>
      </KpiRow>

      <div className="fin-now-cols">
        <Card
          title="Coming up"
          action={
            <Button
              variant="quiet"
              onClick={() => onGo("comingIn")}
              label="See all money coming in"
            >
              See all
            </Button>
          }
        >
          {coming.length === 0 ? (
            <p className="cw-meta">Nothing due in the next six weeks.</p>
          ) : (
            <ul className="fin-feed" aria-label="Coming up">
              {coming.map((c) => {
                const { day, month: mon } = dateParts(c.date);
                return (
                  <li key={c.key} className="fin-feed-row">
                    <span className="fin-feed-date" aria-hidden="true">
                      <b>{day}</b>
                      {mon}
                    </span>
                    <span className="fin-feed-text">
                      <span className="fin-feed-title">{c.title}</span>
                      <span className="fin-feed-sub">
                        <span className="sr-only">{`${Number(day)} ${mon} · `}</span>
                        {c.sub}
                      </span>
                    </span>
                    <span
                      className="fin-feed-amount"
                      data-tone={c.incoming ? "in" : c.late ? "late" : undefined}
                    >
                      {c.usdMinor
                        ? `${usd(c.usdMinor)}${c.amountMinor ? ` ≈ ${cedis(c.amountMinor)}` : ""}`
                        : `${c.incoming ? "+ " : ""}${cedis(c.amountMinor)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Lately"
          action={
            <Button variant="quiet" onClick={() => onGo("activity")} label="See all activity">
              See all
            </Button>
          }
        >
          {recent.length === 0 ? (
            <p className="cw-meta">Nothing recorded yet.</p>
          ) : (
            <ul className="fin-feed" aria-label="Lately">
              {recent.map((t) => {
                const row = lately(t, fundName, profile?.transportCategory || "Transport");
                const Icon: IconType = row.icon;
                const sub = [whenLabel(t.date, today), t.type === "income" ? "" : t.note]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={t.id} className="fin-feed-row">
                    <span className="ov-chip fin-feed-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="fin-feed-text">
                      <span className="fin-feed-title">{row.title}</span>
                      <span className="fin-feed-sub">{sub}</span>
                    </span>
                    <span
                      className="fin-feed-amount"
                      data-tone={row.sign === "+" ? "in" : undefined}
                    >
                      {`${row.sign ? `${row.sign} ` : ""}${cedis(t.amountMinor)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
