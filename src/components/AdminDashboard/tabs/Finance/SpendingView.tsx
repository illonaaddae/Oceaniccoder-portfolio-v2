// Where the money went in a month, against the payday plan: bills by their
// categories, transport, and upkeep (every other category); money paid out
// of funds kept apart; the last six months; and the biggest single costs.
import {
  LuArrowUpDown,
  LuClipboardList,
  LuReceipt,
  LuTriangleAlert,
  LuWallet,
} from "react-icons/lu";
import { useMemo } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { addMonths, monthOf, paidFromFunds, today as todayOf } from "@/utils/finance/ledger";
import { planSpending, plannedLiving } from "@/utils/finance/planSpending";
import { Kpi, KpiRow } from "../shared/listKit";
import type { FinanceState } from "./useFinance";
import { Card, cedis, monthLabel, muted, strong } from "./ui";

const OVER: React.CSSProperties = { color: "var(--status-failed-text)" };

interface SpendRow {
  category: string;
  spentMinor: number;
  plannedMinor: number;
}

function CategoryRow({
  row,
  total,
  planned = false,
  children,
}: {
  row: SpendRow;
  total: number;
  /** Measured against the plan, so nothing planned is said as such. */
  planned?: boolean;
  children?: React.ReactNode;
}) {
  const over = row.plannedMinor > 0 && row.spentMinor > row.plannedMinor;
  // Against its plan when it has one, otherwise as a share of all spending.
  const base = row.plannedMinor > 0 ? row.plannedMinor : total;
  const pct = base > 0 ? Math.min(100, Math.round((row.spentMinor / base) * 100)) : 0;
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold" style={strong}>
          {row.category}
        </span>
        <span className="tabular-nums" style={strong}>
          {cedis(row.spentMinor)}
          <span style={muted}>
            {row.plannedMinor > 0
              ? ` of ${cedis(row.plannedMinor)}`
              : planned
                ? " · nothing planned"
                : " · not in the plan"}
          </span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${row.category}: ${cedis(row.spentMinor)}${
          row.plannedMinor > 0 ? ` of ${cedis(row.plannedMinor)} planned` : ""
        }`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full"
        style={{ background: "var(--analytics-line)" }}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: over ? "var(--status-failed-text)" : "var(--analytics-accent)",
          }}
        />
      </div>
      {over ? (
        <p className="mt-1 text-sm font-semibold" style={OVER}>
          {cedis(row.spentMinor - row.plannedMinor)} over
        </p>
      ) : (
        row.plannedMinor > 0 && (
          <p className="mt-1 text-sm" style={muted}>
            {cedis(row.plannedMinor - row.spentMinor)} left
          </p>
        )
      )}
      {children}
    </li>
  );
}

export function SpendingView({ state, month }: { state: FinanceState; month: string }) {
  const { txns, funds, profile } = state.data;

  const view = useMemo(() => {
    const today = todayOf();
    const plan = planSpending(state.data, profile, month, today);
    // Without a plan: every category, as a share of the month's spending.
    const loose = new Map<string, SpendRow>();
    if (!plan)
      for (const t of txns)
        if (t.type === "expense" && monthOf(t.date) === month) {
          const name = t.category.trim() || "Other";
          const key = name.toLowerCase();
          const row = loose.get(key) ?? { category: name, spentMinor: 0, plannedMinor: 0 };
          row.spentMinor += t.amountMinor;
          loose.set(key, row);
        }
    const spent = plan
      ? plan.spentMinor
      : [...loose.values()].reduce((acc, r) => acc + r.spentMinor, 0);
    const history = Array.from({ length: 6 }, (_, i) => {
      const m = addMonths(month, i - 5);
      return {
        month: m,
        spentMinor: txns
          .filter((t) => t.type === "expense" && monthOf(t.date) === m)
          .reduce((acc, t) => acc + t.amountMinor, 0),
        plannedMinor: profile ? plannedLiving(state.data, profile, m, today) : 0,
      };
    });
    return {
      plan,
      loose: [...loose.values()].sort((a, b) => b.spentMinor - a.spentMinor),
      spent,
      planned: plan?.plannedMinor ?? 0,
      lastMonth: history[history.length - 2]?.spentMinor ?? 0,
      history,
      fromFunds: paidFromFunds(txns, funds, month),
      biggest: txns
        .filter((t) => t.type === "expense" && monthOf(t.date) === month)
        .sort((a, b) => b.amountMinor - a.amountMinor)
        .slice(0, 5),
    };
  }, [state.data, profile, funds, month, txns]);

  const left = view.planned - view.spent;
  const change = view.spent - view.lastMonth;
  const chartData = view.history.map((h) => ({
    label: monthLabel(h.month),
    spent: h.spentMinor / 100,
    planned: h.plannedMinor > 0 ? h.plannedMinor / 100 : null,
  }));
  const plan = view.plan;

  return (
    <div className="space-y-6">
      <KpiRow loading={false}>
        <Kpi icon={LuReceipt} label={`Living costs in ${monthLabel(month)}`} money>
          {cedis(view.spent)}
        </Kpi>
        <Kpi
          icon={LuClipboardList}
          label="Planned for living"
          money={!!plan}
          sub={plan ? "Bills, transport and upkeep" : undefined}
        >
          {plan ? cedis(view.planned) : "No plan"}
        </Kpi>
        <Kpi
          icon={left < 0 ? LuTriangleAlert : LuWallet}
          tone={left < 0 && plan ? "danger" : undefined}
          label={left < 0 ? "Over the plan by" : "Left to spend"}
          money={!!plan}
          sub={
            plan ? (
              <span className="cw-status fin-chip" data-tone={left < 0 ? "warn" : "ok"}>
                {left < 0 ? "Over" : "Within plan"}
              </span>
            ) : undefined
          }
        >
          {plan ? cedis(Math.abs(left)) : "No plan"}
        </Kpi>
        <Kpi
          icon={LuArrowUpDown}
          label={`Against ${monthLabel(addMonths(month, -1))}`}
          money
          sub={
            <>
              {change !== 0 && (
                <span className="cw-status fin-chip" data-tone={change > 0 ? "warn" : "ok"}>
                  {change > 0 ? "More spent" : "Less spent"}
                </span>
              )}
              <span>{cedis(view.lastMonth)} last month</span>
            </>
          }
        >
          {`${change > 0 ? "+" : change < 0 ? "−" : ""}${cedis(Math.abs(change))}`}
        </Kpi>
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Where it went">
          {plan ? (
            <ul className="divide-y divide-[var(--analytics-line)]">
              {plan.bills.map((b) => (
                <CategoryRow
                  key={`bill-${b.category}`}
                  row={{
                    category: b.label,
                    spentMinor: b.spentMinor,
                    plannedMinor: b.plannedMinor,
                  }}
                  total={view.spent}
                  planned
                />
              ))}
              <CategoryRow
                planned
                row={{
                  category: plan.transport.category || "Transport",
                  spentMinor: plan.transport.spentMinor,
                  plannedMinor: plan.transport.plannedMinor,
                }}
                total={view.spent}
              />
              <CategoryRow
                planned
                row={{
                  category: "Upkeep",
                  spentMinor: plan.upkeep.spentMinor,
                  plannedMinor: plan.upkeep.plannedMinor,
                }}
                total={view.spent}
              >
                {plan.upkeep.categories.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm" aria-label="Upkeep by category">
                    {plan.upkeep.categories.map((c) => (
                      <li key={c.category} className="flex justify-between gap-3">
                        <span style={muted}>{c.category}</span>
                        <span className="tabular-nums" style={strong}>
                          {cedis(c.spentMinor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CategoryRow>
            </ul>
          ) : view.loose.length === 0 ? (
            <p className="text-sm" style={muted}>
              No spending recorded in {monthLabel(month)}.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--analytics-line)]">
              {view.loose.map((r) => (
                <CategoryRow key={r.category} row={r} total={view.spent} />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Biggest costs">
            {view.biggest.length === 0 ? (
              <p className="text-sm" style={muted}>
                None yet.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {view.biggest.map((t) => (
                  <li key={t.id} className="flex justify-between gap-3">
                    <span className="min-w-0" style={strong}>
                      {t.note || t.category}
                      <span style={muted}>
                        {" "}
                        · {t.note ? `${t.category} · ` : ""}
                        {t.date}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums font-semibold" style={strong}>
                      {cedis(t.amountMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Paid from savings">
            {view.fromFunds.length === 0 ? (
              <p className="text-sm" style={muted}>
                Nothing paid out of a fund in {monthLabel(month)}.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {view.fromFunds.map((f) => (
                  <li key={f.fundId} className="flex justify-between gap-3">
                    <span style={strong}>{f.name}</span>
                    <span className="tabular-nums font-semibold" style={strong}>
                      {cedis(f.spentMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card title="Last six months">
        <div className="h-64" role="img" aria-label={chartSummary(view.history)}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--analytics-line)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} width={56} />
              <Tooltip
                formatter={(v: number, name: string) => [
                  cedis(Math.round(v * 100)),
                  name === "spent" ? "Spent" : "Planned",
                ]}
              />
              <Bar
                isAnimationActive={false}
                dataKey="spent"
                fill="var(--analytics-accent)"
                radius={[4, 4, 0, 0]}
              />
              <Line
                isAnimationActive={false}
                type="stepAfter"
                dataKey="planned"
                stroke="var(--text-secondary)"
                strokeDasharray="4 4"
                dot={{ r: 3, fill: "var(--text-secondary)" }}
                connectNulls={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-sm" style={muted} aria-hidden="true">
          Bars: spent · Dashed line: planned
        </p>
      </Card>
    </div>
  );
}

function chartSummary(history: { month: string; spentMinor: number }[]): string {
  return `Living costs by month: ${history
    .map((h) => `${monthLabel(h.month)} ${cedis(h.spentMinor)}`)
    .join(", ")}.`;
}
