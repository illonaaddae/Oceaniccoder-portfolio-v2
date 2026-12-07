import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Rate } from "@/types/finance";
import { Card, focusRing, muted, strong, useTheme } from "./ui";

/** The chart covers the last 8 weeks of kept days. */
const CHART_DAYS = 56;

const CURRENCIES = [
  { key: "usd", code: "USD", symbol: "US$", name: "US dollar" },
  { key: "gbp", code: "GBP", symbol: "£", name: "pound" },
  { key: "eur", code: "EUR", symbol: "€", name: "euro" },
] as const;
type Currency = (typeof CURRENCIES)[number];

const two = (n: number) =>
  n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "7 Dec 2026", or "7 Dec" for the chart's axis. */
const dayLabel = (day: string, year = true) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year && { year: "numeric" }),
    timeZone: "UTC",
  });

/**
 * Today's cedi rates against the dollar, pound and euro, and a chart of the
 * days kept so far. Mid-market rates from ExchangeRate-API, whose free terms
 * ask for the attribution link shown here.
 */
export function RatesCard({ rates }: { rates: Rate[] }) {
  const [shown, setShown] = useState<Currency>(CURRENCIES[0]);
  const latest = rates[rates.length - 1];
  const recent = rates.slice(-CHART_DAYS);

  return (
    <Card title="Cedi rates">
      {!latest ? (
        <p className="text-sm" style={muted}>
          Rates couldn&apos;t be loaded today.
        </p>
      ) : (
        <div className="space-y-3">
          <ul className="grid grid-cols-1 gap-1 text-sm font-semibold tabular-nums sm:grid-cols-3">
            {CURRENCIES.map((c) => (
              <li key={c.key} style={strong}>
                {`${c.symbol}1 = GH₵ ${two(latest[c.key])}`}
              </li>
            ))}
          </ul>
          <p className="text-xs" style={muted}>
            {`Rates for ${dayLabel(latest.day)}`}
          </p>
          {recent.length < 2 ? (
            <p className="text-sm" style={muted}>
              The chart starts once a few days are kept.
            </p>
          ) : (
            <RatesChart days={recent} shown={shown} onShow={setShown} />
          )}
          <p className="text-xs" style={muted}>
            Mid-market rates, not the Bank of Ghana rate. For following the cedi, not trading.
          </p>
          <p className="text-xs" style={muted}>
            <a
              href={latest.source}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
              style={strong}
            >
              Rates By Exchange Rate API
            </a>
          </p>
        </div>
      )}
    </Card>
  );
}

function RatesChart({
  days,
  shown,
  onShow,
}: {
  days: Rate[];
  shown: Currency;
  onShow: (c: Currency) => void;
}) {
  const theme = useTheme();
  const caption = `Cedis per ${shown.name}, since ${dayLabel(days[0].day)}`;
  const points = days.map((d) => ({ day: dayLabel(d.day, false), cedis: d[shown.key] }));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Currency in the chart">
        {CURRENCIES.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={c.key === shown.key}
            onClick={() => onShow(c)}
            className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-semibold ${focusRing(theme)}`}
            style={
              c.key === shown.key
                ? {
                    background: "var(--accent-teal-subtle)",
                    borderColor: "var(--accent-teal)",
                    color: "var(--text-primary)",
                  }
                : { borderColor: "var(--analytics-line)", color: "var(--text-secondary)" }
            }
          >
            {c.code}
          </button>
        ))}
      </div>
      <p className="text-xs" style={muted} aria-hidden="true">
        {caption}
      </p>
      <div className="h-40" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ left: 0, right: 16, top: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
            <XAxis
              dataKey="day"
              tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
              width={48}
              domain={["auto", "auto"]}
              tickFormatter={(v: number) => two(v)}
            />
            <Tooltip formatter={(v: number) => `GH₵ ${two(v)}`} />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="cedis"
              stroke="var(--accent-teal)"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Cedis</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{dayLabel(d.day)}</td>
              <td>{two(d[shown.key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
