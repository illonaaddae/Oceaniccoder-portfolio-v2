// Personal wealth if the plan holds: the next 5 years of contributions, drawn.
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { addMonths, contributedInto, currentMonth, today } from "@/utils/finance/ledger";
import { contributionSeries } from "@/utils/finance/projection";
import { plannedWealth } from "@/utils/finance/planSpending";
import type { FinanceState } from "../useFinance";
import { Card, cedis, monthLabel, muted, strong } from "../ui";

const HORIZONS = [12, 36, 60];

/** Personal wealth if the plan holds: today's balance plus monthly contributions, no returns. */
export function WealthProjection({ state }: { state: FinanceState }) {
  const { activeFunds, balances } = state;
  const txns = state.data.txns;
  const start = currentMonth();
  const wealth = useMemo(() => activeFunds.filter((f) => f.group === "wealth"), [activeFunds]);
  const series = useMemo(() => {
    const balance = wealth.reduce((acc, f) => acc + (balances.get(f.id) ?? 0), 0);
    // The payday plan's saving into wealth; without a plan, the funds' own monthly amounts.
    const profile = state.data.profile;
    const monthly = profile
      ? plannedWealth(state.data, profile, start, today())
      : wealth.reduce((acc, f) => acc + f.monthlyMinor, 0);
    const saved = contributedInto(txns, new Set(wealth.map((f) => f.id)), start);
    return contributionSeries(balance, monthly, 60, saved).map((minor, i) => ({
      month: monthLabel(addMonths(start, i)),
      cedis: minor / 100,
    }));
  }, [balances, start, txns, wealth, state.data]);
  if (wealth.length === 0) return null;
  return (
    <Card title="Personal wealth if you keep the plan">
      <dl className="mb-3 grid grid-cols-3 gap-2 text-sm">
        {HORIZONS.map((h) => (
          <div key={h}>
            <dt style={muted}>
              {h / 12} year{h > 12 ? "s" : ""}
            </dt>
            <dd className="font-bold tabular-nums" style={strong}>
              {cedis(Math.round(series[h].cedis * 100))}
            </dd>
          </div>
        ))}
      </dl>
      <div className="h-48" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ left: 8, right: 24, top: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
              // Recharts drops labels that would come closer than this, so
              // they don't overlap on a narrow screen.
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} width={56} />
            <Tooltip formatter={(v: number) => cedis(Math.round(v * 100))} />
            <Area
              isAnimationActive={false}
              type="monotone"
              dataKey="cedis"
              stroke="var(--accent-teal)"
              fill="var(--accent-teal-subtle)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs" style={muted}>
        Contributions only. Interest from treasury bills or funds would be extra and is never
        assumed.
      </p>
    </Card>
  );
}
