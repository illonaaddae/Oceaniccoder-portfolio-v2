// Pots: where the money is kept. Totals, then three shelves (Must-haves,
// Wealth, Goals) of pots, each a tile with a gauge of how full it is and a +
// for moving money. A tile opens the pot's drawer: its figures, rent's
// renewal or the emergency cover, history and every action on it.
import { useId, useMemo, useState, type CSSProperties } from "react";
import type { IconType } from "react-icons";
import {
  LuCoins,
  LuHouse,
  LuLandmark,
  LuPiggyBank,
  LuPlus,
  LuShield,
  LuTarget,
  LuTrendingUp,
  LuWallet,
} from "react-icons/lu";
import type { Fund, FundGroup } from "@/types/finance";
import { financeApi } from "@/services/api/finance";
import { currentMonth, idsOf, monthSummary, today as todayOf } from "@/utils/finance/ledger";
import type { PaydayPlan } from "@/utils/finance/plan";
import { planStreak } from "@/utils/finance/planSpending";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { Kpi, KpiRow } from "../shared/listKit";
import { myBanksOf } from "./Brief/YourBanks";
import { FundForm } from "./FundForm";
import { dayLabel } from "./PlanCards";
import type { MoneyTarget } from "./Pots/MoneyDrawer";
import { PRIORITY_LABEL, PotDrawer } from "./Pots/PotDrawer";
import { SHELVES, potFacts, shelfOf, type PotFacts } from "./Pots/potFacts";
import type { PotPlan } from "./Pots/usePotPlan";
import { WealthProjection } from "./Pots/WealthProjection";
import type { FinanceState } from "./useFinance";
import { Card, cedis, monthLabel, useTheme } from "./ui";

const ICONS: Record<FundGroup, IconType> = {
  rent: LuHouse,
  emergency: LuShield,
  wealth: LuTrendingUp,
  goal: LuTarget,
};

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

interface Chip {
  text: string;
  tone?: "ok" | "warn";
}

/** The line under a pot's balance, and its chips. */
function describe(
  fund: Fund,
  facts: PotFacts,
  plan: PaydayPlan | null,
  goalMonths: number,
): { sub: string; chips: Chip[] } {
  const chips: Chip[] = [];
  const perPayday = facts.perPaydayMinor > 0 ? `${whole(facts.perPaydayMinor)} a payday` : "";
  if (fund.archived) chips.push({ text: "Archived" });
  if (fund.group === "rent" || plan?.rent?.fundId === fund.id) {
    const rent = plan?.rent?.fundId === fund.id ? plan.rent : null;
    const renews = fund.targetDate ? ` · renews ${dayLabel(fund.targetDate, { year: false })}` : "";
    const sub = fund.targetMinor > 0 ? `of ${whole(fund.targetMinor)}${renews}` : "";
    if (rent?.needsSetup) chips.push({ text: "Needs a target and date", tone: "warn" });
    // Covered by late client money still counts as at risk.
    else if (rent && rent.stillNeededMinor === 0)
      chips.push(rent.atRisk ? { text: "At risk", tone: "warn" } : { text: "Covered", tone: "ok" });
    else if (rent) {
      chips.push({
        text: `${whole(rent.perPaydayMinor)} a payday`,
        tone: rent.atRisk ? "warn" : undefined,
      });
      if (rent.paydaysLeft > 0)
        chips.push({
          text: `${rent.paydaysLeft} payday${rent.paydaysLeft === 1 ? "" : "s"} left`,
        });
      if (rent.atRisk) chips.push({ text: "At risk", tone: "warn" });
    }
    return { sub, chips };
  }
  if (fund.group === "emergency") {
    const sub = plan ? `${plan.emergency.monthsCovered} of ${goalMonths} months` : "";
    if (facts.goalMinor > 0 && facts.balanceMinor >= facts.goalMinor)
      chips.push({ text: "Goal reached", tone: "ok" });
    else if (perPayday) chips.push({ text: perPayday });
    return { sub, chips };
  }
  if (fund.group === "wealth") {
    if (perPayday) chips.push({ text: perPayday });
    return { sub: fund.institution, chips };
  }
  const priority = PRIORITY_LABEL[fund.priority ?? 2];
  if (priority) chips.push({ text: priority });
  if (facts.goalMinor > 0 && facts.balanceMinor >= facts.goalMinor)
    chips.push({ text: "Target reached", tone: "ok" });
  else if (perPayday) chips.push({ text: perPayday });
  const by = fund.targetDate ? ` · by ${monthLabel(fund.targetDate.slice(0, 7))}` : "";
  return { sub: facts.goalMinor > 0 ? `of ${whole(facts.goalMinor)}${by}` : "", chips };
}

function PotTile({
  fund,
  facts,
  sub,
  chips,
  onOpen,
  onAdd,
}: {
  fund: Fund;
  facts: PotFacts;
  sub: string;
  chips: Chip[];
  onOpen: () => void;
  onAdd: () => void;
}) {
  const Icon = ICONS[fund.group];
  const nameId = useId();
  const warn = chips.some((c) => c.tone === "warn");
  return (
    <li className="fin-pot" aria-labelledby={nameId} data-archived={fund.archived || undefined}>
      <span className="fin-jar" data-tone={warn ? "warn" : undefined} aria-hidden="true">
        <span style={{ height: `${Math.round(facts.fill * 100)}%` }} />
      </span>
      <div className="fin-pot-main">
        <h3 className="fin-pot-name" id={nameId}>
          <button type="button" className="fin-pot-open" aria-haspopup="dialog" onClick={onOpen}>
            <Icon aria-hidden="true" />
            {fund.name}
          </button>
        </h3>
        <p className="fin-pot-bal">{whole(facts.balanceMinor)}</p>
        {sub && <p className="fin-pot-sub">{sub}</p>}
      </div>
      {!fund.archived && (
        <button
          type="button"
          className="fin-pot-add"
          aria-label={`Add money to ${fund.name}`}
          onClick={onAdd}
        >
          <LuPlus aria-hidden="true" />
        </button>
      )}
      {/* After the + in the DOM, but drawn under the name: the row is the
          tile's full width, so a long chip fits on a narrow tile. */}
      {chips.length > 0 && (
        <ul className="fin-pot-chips" aria-label={`${fund.name} status`}>
          {chips.map((c) => (
            <li key={c.text} className="fin-pot-chip" data-tone={c.tone}>
              {c.text}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * The rows the shelves share, so a tile lines up with the tiles beside it on
 * the other shelves: one row per tile on the fullest shelf (an empty shelf's
 * "None yet." takes one), plus the heads' row. Read by the subgrid in finance.css.
 */
function shelfRows(shelves: { funds: Fund[]; askEmergency: boolean }[]): CSSProperties {
  const potRows = Math.max(1, ...shelves.map((s) => s.funds.length + Number(s.askEmergency)));
  return { "--fin-pot-rows": potRows, "--fin-rows": potRows + 1 } as CSSProperties;
}

export function PotsView({
  state,
  potPlan,
  onMoney,
}: {
  state: FinanceState;
  potPlan: PotPlan;
  /** Opens the money drawer, which FinanceTab keeps for the header's Move money too. */
  onMoney: (target: MoneyTarget) => void;
}) {
  const theme = useTheme();
  const month = currentMonth();
  const today = todayOf();
  const { data } = state;
  const profile = data.profile;
  const { plan, perPayday, emergencyTargetMinor, biggestWealthMinor } = potPlan;
  const [potId, setPotId] = useState<string | null>(null);
  const [newFund, setNewFund] = useState<FundGroup | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const totals = useMemo(() => {
    const balanceOf = (id: string) => state.balances.get(id) ?? 0;
    return {
      inPots: state.activeFunds.reduce((a, f) => a + balanceOf(f.id), 0),
      wealth: [...idsOf(data.funds, "wealth")].reduce((a, id) => a + balanceOf(id), 0),
      summary: monthSummary(data.txns, data.funds, month),
      streak: profile ? planStreak(data, profile, month, today) : 0,
    };
  }, [data, profile, month, today, state.balances, state.activeFunds]);

  const archived = data.funds.filter((f) => f.archived);
  const shown = showArchived ? [...state.activeFunds, ...archived] : state.activeFunds;
  const pot = data.funds.find((f) => f.id === potId) ?? null;
  const mon = monthLabel(month);
  const rate = totals.summary.savingsRate;
  const hasEmergency = state.activeFunds.some((f) => f.group === "emergency");
  const shelves = SHELVES.map((shelf) => ({
    shelf,
    // Rent before emergency on Must-haves; otherwise the funds' own order.
    funds: shown
      .filter((f) => shelfOf(f.group) === shelf.key)
      .sort((a, b) => Number(a.group !== "rent") - Number(b.group !== "rent")),
    askEmergency: shelf.key === "must" && !hasEmergency,
  }));

  return (
    <div className="space-y-6">
      <KpiRow loading={false}>
        <Kpi icon={LuPiggyBank} label="In pots" money>
          {cedis(totals.inPots)}
        </Kpi>
        <Kpi icon={LuWallet} label="Cash on hand" money>
          {cedis(state.cash)}
        </Kpi>
        <Kpi
          icon={LuLandmark}
          label="Personal wealth"
          money
          sub={totals.streak > 0 ? `${totals.streak}-month saving streak` : undefined}
        >
          {cedis(totals.wealth)}
        </Kpi>
        <Kpi
          icon={LuCoins}
          label={`Saved to wealth in ${mon}`}
          money
          sub={
            rate === null
              ? `No income in ${mon}`
              : `${Math.round(rate * 100)}% of ${whole(totals.summary.income)} income`
          }
        >
          {cedis(totals.summary.savedToWealth)}
        </Kpi>
      </KpiRow>

      {shown.length === 0 ? (
        <Card>
          <p className="cw-meta">
            {archived.length > 0
              ? "Every fund is archived. Use Show archived to see them."
              : "No funds yet. Use New fund to add one, such as rent, an emergency fund or savings."}
          </p>
          <div className="fin-paid-actions">
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              onClick={() => setNewFund("goal")}
            >
              <LuPlus aria-hidden="true" />
              New fund
            </button>
          </div>
        </Card>
      ) : (
        <div className="fin-shelves" style={shelfRows(shelves)}>
          {shelves.map(({ shelf: s, funds, askEmergency }) => {
            const headId = `fin-shelf-${s.key}`;
            return (
              <section key={s.key} className="fin-shelf" aria-labelledby={headId}>
                <div className="fin-shelf-head">
                  <h2 id={headId} className="fin-shelf-title">
                    {s.label}
                  </h2>
                  {s.key === "goal" && (
                    <button
                      type="button"
                      className="rd-btn rd-btn-secondary cw-btn"
                      onClick={() => setNewFund("goal")}
                    >
                      <LuPlus aria-hidden="true" />
                      New fund
                    </button>
                  )}
                </div>
                <ul className="fin-pots" data-row-list tabIndex={-1}>
                  {funds.map((f) => {
                    const facts = potFacts(f, {
                      balanceMinor: state.balances.get(f.id) ?? 0,
                      perPaydayMinor: perPayday.get(f.id) ?? 0,
                      emergencyTargetMinor,
                      biggestWealthMinor,
                      today,
                    });
                    const { sub, chips } = describe(f, facts, plan, profile?.emergencyMonths ?? 0);
                    return (
                      <PotTile
                        key={f.id}
                        fund={f}
                        facts={facts}
                        sub={sub}
                        chips={chips}
                        onOpen={() => setPotId(f.id)}
                        onAdd={() => onMoney({ fundId: f.id, mode: "add" })}
                      />
                    );
                  })}
                  {askEmergency && (
                    <li className="fin-pot fin-pot-empty">
                      <div className="fin-pot-main">
                        <h3 className="fin-pot-name">
                          <LuShield aria-hidden="true" />
                          Emergency
                        </h3>
                        <p className="fin-pot-sub">
                          No emergency fund yet. Once there is one, the plan saves into it.
                        </p>
                        <button
                          type="button"
                          className="rd-btn rd-btn-secondary cw-btn"
                          onClick={() => setNewFund("emergency")}
                        >
                          <LuPlus aria-hidden="true" />
                          New emergency fund
                        </button>
                      </div>
                    </li>
                  )}
                  {funds.length === 0 && !askEmergency && (
                    <li className="fin-pot-none cw-meta">None yet.</li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {archived.length > 0 && (
        <div className="fin-paid-actions">
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Hide archived" : `Show archived (${archived.length})`}
          </button>
        </div>
      )}

      <WealthProjection state={state} />

      <PotDrawer
        state={state}
        fund={pot}
        plan={plan}
        onClose={() => setPotId(null)}
        onMoney={(fundId, mode) => {
          setPotId(null);
          onMoney({ fundId, mode });
        }}
      />
      <DetailDrawer
        open={newFund !== null}
        onClose={() => setNewFund(null)}
        theme={theme}
        title="New fund"
      >
        {newFund && (
          <FundForm
            group={newFund}
            institutions={state.data.institutions ?? []}
            myBanks={myBanksOf(state)}
            announce={state.announce}
            onCancel={() => setNewFund(null)}
            onSave={async (input) => {
              await state.mutate((version) => financeApi.saveFund(input, version));
              state.announce(`Saved ${input.name}`);
              setNewFund(null);
            }}
          />
        )}
      </DetailDrawer>
    </div>
  );
}
