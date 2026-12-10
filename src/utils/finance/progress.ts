// Month-by-month progress for the Progress view: what is kept in funds at the
// end of each month, and the share of income saved. Cash is left out on
// purpose: it has no opening balance, so a total built on it would mislead.
import type { Fund, Txn } from "@/types/finance";
import { addMonths, fundBalances, monthOf, monthSummary, monthsBetween } from "./ledger";

export interface ProgressPoint {
  month: string;
  /** The total of every fund's balance at the end of the month. */
  savedMinor: number;
  incomeMinor: number;
  savedToWealthMinor: number;
  /** savedToWealth over income, as the Overview counts it; null with no income. */
  rate: number | null;
}

export interface ProgressTotals {
  savedMinor: number;
  /** The last month's total less the first month's. */
  changeMinor: number;
  /** Across the months that had income, weighted by income; null with none. */
  averageRate: number | null;
}

/** The total held across all funds once the month is over. */
export function savedAtMonthEnd(txns: Txn[], month: string): number {
  let total = 0;
  for (const balance of fundBalances(txns.filter((t) => monthOf(t.date) <= month)).values())
    total += balance;
  return total;
}

/** One point per month, oldest first, ending at `endMonth`: at most `count` of them. */
export function progressSeries(
  txns: Txn[],
  funds: Fund[],
  endMonth: string,
  count: number,
): ProgressPoint[] {
  const months = txns.map((t) => monthOf(t.date)).filter((m) => m <= endMonth);
  if (months.length === 0) return [];
  const first = months.reduce((a, b) => (a < b ? a : b));
  const span = Math.min(count, monthsBetween(first, endMonth) + 1);
  return Array.from({ length: span }, (_, i) => {
    const month = addMonths(endMonth, i - span + 1);
    const summary = monthSummary(txns, funds, month);
    return {
      month,
      savedMinor: savedAtMonthEnd(txns, month),
      incomeMinor: summary.income,
      savedToWealthMinor: summary.savedToWealth,
      rate: summary.savingsRate,
    };
  });
}

export function progressTotals(series: ProgressPoint[]): ProgressTotals {
  if (series.length === 0) return { savedMinor: 0, changeMinor: 0, averageRate: null };
  const last = series[series.length - 1];
  let income = 0;
  let saved = 0;
  for (const p of series) {
    if (p.incomeMinor <= 0) continue;
    income += p.incomeMinor;
    saved += p.savedToWealthMinor;
  }
  return {
    savedMinor: last.savedMinor,
    changeMinor: last.savedMinor - series[0].savedMinor,
    averageRate: income > 0 ? saved / income : null,
  };
}

/**
 * A rate bar's outline, rounded at the end away from zero: the top of a bar
 * above zero, the bottom of one below. `sign` is the value's sign; the height
 * may come either way round.
 */
export function rateBarPath(x: number, y: number, w: number, h: number, sign: number): string {
  const top = Math.min(y, y + h);
  const bottom = Math.max(y, y + h);
  const r = Math.min(4, bottom - top, w / 2);
  if (sign >= 0)
    return `M${x} ${bottom} V${top + r} Q${x} ${top} ${x + r} ${top} H${x + w - r} Q${x + w} ${top} ${x + w} ${top + r} V${bottom} Z`;
  return `M${x} ${top} V${bottom - r} Q${x} ${bottom} ${x + r} ${bottom} H${x + w - r} Q${x + w} ${bottom} ${x + w} ${bottom - r} V${top} Z`;
}
