import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { currentMonth } from "@/utils/finance/ledger";
import {
  progressSeries,
  progressTotals,
  rateBarPath,
  type ProgressPoint,
} from "@/utils/finance/progress";
import { CHART_COLORS, TableDisclosure, axisTick } from "../Analytics/ChartCard";
import { compactNumber } from "../Analytics/metrics/format";
import type { FinanceState } from "./useFinance";
import { Card, Stat, cedis, monthLabel, muted, strong } from "./ui";

/** A year is enough to see a trend without the bars getting thin on a phone. */
const MONTHS_SHOWN = 12;
const LINE = CHART_COLORS.invoice;

const pct = (rate: number) => `${Math.round(rate * 100)}%`;
const rateText = (rate: number | null) => (rate === null ? "No income recorded" : pct(rate));
const signed = (minor: number) => (minor > 0 ? `+${cedis(minor)}` : cedis(minor));

interface ChartRow {
  label: string;
  saved: number;
  rate: number | null;
  point: ProgressPoint;
}

function HoverCard({ row, kind }: { row: ChartRow | undefined; kind: "saved" | "rate" }) {
  if (!row) return null;
  return (
    <div
      className="rounded-xl border px-3 py-2 text-xs shadow-lg"
      style={{ background: "var(--analytics-card)", borderColor: "var(--analytics-line)" }}
    >
      <p className="font-bold" style={strong}>
        {monthLabel(row.point.month)}
      </p>
      {kind === "saved" ? (
        <p className="tabular-nums" style={muted}>
          {cedis(row.point.savedMinor)} saved
        </p>
      ) : (
        <>
          <p className="tabular-nums" style={muted}>
            {rateText(row.point.rate)}
          </p>
          {row.point.rate !== null && (
            <p className="tabular-nums" style={muted}>
              {signed(row.point.savedToWealthMinor)} to wealth from {cedis(row.point.incomeMinor)}{" "}
              income
            </p>
          )}
        </>
      )}
    </div>
  );
}

const tooltipProps = (kind: "saved" | "rate") => ({
  cursor: kind === "saved" ? { stroke: CHART_COLORS.grid } : { fill: "var(--analytics-line-soft)" },
  wrapperStyle: { outline: "none" },
  content: ({ active, payload }: { active?: boolean; payload?: { payload?: ChartRow }[] }) =>
    active ? <HoverCard row={payload?.[0]?.payload} kind={kind} /> : null,
});

/** A rate bar, rounded at its end away from zero (recharts rounds the top either way). */
function RateBar(props: unknown) {
  const { x, y, width, height, fill, payload } = (props ?? {}) as Record<string, unknown>;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    height === 0
  )
    return <g />;
  const rate = (payload as ChartRow | undefined)?.rate ?? 0;
  return <path d={rateBarPath(x, y, width, height, rate)} fill={String(fill)} />;
}

// nowrap: on a phone the table scrolls inside its box rather than breaking amounts.
const cell = "whitespace-nowrap py-2 pr-3";
const headCell = "py-2 pr-3 text-left text-xs font-semibold uppercase";

export function ProgressView({ state }: { state: FinanceState }) {
  const { txns, funds } = state.data;
  const series = useMemo(
    () => progressSeries(txns, funds, currentMonth(), MONTHS_SHOWN),
    [txns, funds],
  );

  if (series.length === 0) {
    // Records can be dated ahead (a planned opening balance); say so rather than "nothing".
    const firstMonth = txns.reduce<string | null>(
      (min, t) => (min === null || t.date < min ? t.date : min),
      null,
    );
    return (
      <Card title="Progress">
        <p className="text-sm" style={muted}>
          {firstMonth
            ? `Your records start in ${monthLabel(firstMonth.slice(0, 7))}, so progress appears from then.`
            : "Nothing to show yet. Record a fund's opening balance or a transaction and your progress appears here month by month."}
        </p>
      </Card>
    );
  }

  const totals = progressTotals(series);
  const rows: ChartRow[] = series.map((p) => ({
    label: monthLabel(p.month),
    saved: p.savedMinor / 100,
    rate: p.rate === null ? null : Math.round(p.rate * 1000) / 10,
    point: p,
  }));
  const first = monthLabel(series[0].month);
  const withIncome = series.filter((p) => p.incomeMinor > 0).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          label="Total saved"
          value={cedis(totals.savedMinor)}
          note={`Across all funds, ${monthLabel(series[series.length - 1].month)}`}
        />
        <Stat
          label={`Change since ${first}`}
          value={signed(totals.changeMinor)}
          note={series.length === 1 ? "Only one month recorded so far" : undefined}
        />
        <Stat
          label="Average savings rate"
          value={rateText(totals.averageRate)}
          note={
            withIncome > 0
              ? `Wealth saved ÷ income, over ${withIncome} ${withIncome === 1 ? "month" : "months"}`
              : undefined
          }
        />
      </div>

      <Card title="Total saved by month">
        <p className="mb-3 text-xs" style={muted}>
          What your funds held at the end of each month. Cash isn't included, because the app has no
          starting cash balance; interest counts once you record it as a deposit.
        </p>
        <div aria-hidden="true" data-progress-chart>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} strokeDasharray="2 4" />
              <XAxis
                dataKey="label"
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                minTickGap={12}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={(v: number) => compactNumber(v)}
              />
              <Tooltip {...tooltipProps("saved")} />
              <Line
                dataKey="saved"
                // Straight segments: a smoothed curve draws bumps between months that look like data.
                type="linear"
                stroke={LINE}
                strokeWidth={2}
                dot={{ r: 4, fill: LINE, stroke: "var(--analytics-card)", strokeWidth: 2 }}
                activeDot={{ r: 5, fill: LINE, stroke: "var(--analytics-card)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <TableDisclosure summary="Show total saved as a table">
          <table className="w-full text-sm">
            <caption className="sr-only">Total saved by month</caption>
            <thead style={muted}>
              <tr>
                <th scope="col" className={headCell}>
                  Month
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  Total saved
                </th>
              </tr>
            </thead>
            <tbody style={strong}>
              {series.map((p) => (
                <tr key={p.month} className="border-t border-[var(--border-subtle)]">
                  <th scope="row" className={`${cell} text-left font-normal`}>
                    {monthLabel(p.month)}
                  </th>
                  <td className={`${cell} text-right tabular-nums`}>{cedis(p.savedMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableDisclosure>
      </Card>

      <Card title="Savings rate by month">
        <p className="mb-3 text-xs" style={muted}>
          The share of each month's income that went into your wealth funds, as the Overview counts
          it. Months without recorded income have no bar.
        </p>
        <div aria-hidden="true" data-progress-chart>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} strokeDasharray="2 4" />
              <XAxis
                dataKey="label"
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                minTickGap={12}
              />
              <YAxis
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={(v: number) => `${v}%`}
              />
              <ReferenceLine y={0} stroke={CHART_COLORS.axis} />
              <Tooltip {...tooltipProps("rate")} />
              <Bar
                dataKey="rate"
                fill={LINE}
                shape={RateBar}
                maxBarSize={36}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <TableDisclosure summary="Show savings rate as a table">
          <table className="w-full text-sm">
            <caption className="sr-only">Savings rate by month</caption>
            <thead style={muted}>
              <tr>
                <th scope="col" className={headCell}>
                  Month
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  Rate
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  Income
                </th>
                <th scope="col" className={`${headCell} text-right`}>
                  To wealth
                </th>
              </tr>
            </thead>
            <tbody style={strong}>
              {series.map((p) => (
                <tr key={p.month} className="border-t border-[var(--border-subtle)]">
                  <th scope="row" className={`${cell} text-left font-normal`}>
                    {monthLabel(p.month)}
                  </th>
                  <td className={`${cell} text-right tabular-nums`}>{rateText(p.rate)}</td>
                  <td className={`${cell} text-right tabular-nums`}>{cedis(p.incomeMinor)}</td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {cedis(p.savedToWealthMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableDisclosure>
      </Card>
    </div>
  );
}
