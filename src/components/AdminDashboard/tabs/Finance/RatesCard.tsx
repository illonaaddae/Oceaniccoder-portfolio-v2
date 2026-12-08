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

/** The chart covers the 8 weeks up to the latest kept day, in calendar days. */
const CHART_DAYS = 56;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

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
  new Date(dayMs(day)).toLocaleDateString("en-GB", {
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
  // Days the owner didn't open Finance have no rate, so cut by date, not by count.
  const since = latest ? dayMs(latest.day) - (CHART_DAYS - 1) * DAY_MS : 0;
  const recent = rates.filter((r) => dayMs(r.day) >= since);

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
  // A time axis, so a gap of missed days takes its true width on the chart.
  const points = days.map((d) => ({ t: dayMs(d.day), cedis: d[shown.key] }));
  const tickDay = (t: number) => dayLabel(new Date(t).toISOString().slice(0, 10), false);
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
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={tickDay}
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
            <Tooltip
              labelFormatter={(t: number) => tickDay(t)}
              formatter={(v: number) => `GH₵ ${two(v)}`}
            />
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
