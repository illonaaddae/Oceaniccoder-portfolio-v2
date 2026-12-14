// Where this payday's money comes from, line by line: the salary first, then
// anything she chooses to count (a client payment due around payday, or
// emergency savings). Nothing here records money; it only shows whether the
// payday is covered and from what.
import type { ExpectedIncome } from "@/types/finance";
import type { FlowLine } from "./flowLines";

export interface CoverSource {
  key: string;
  label: string;
  sub: string;
  amountMinor: number;
  kind: "salary" | "client" | "emergency";
  /** A client payment's due date. */
  dueOn?: string;
}

export interface CoveredLine extends FlowLine {
  /** What each source puts into this line, in source order. */
  parts: { sourceKey: string; amountMinor: number }[];
  uncoveredMinor: number;
}

export interface Cover {
  lines: CoveredLine[];
  /** What the spending lines and rent ask for (pots left out). */
  needMinor: number;
  /** What no source covers. */
  shortMinor: number;
  /** What the counted sources leave over, shown as "Into pots". */
  spareMinor: number;
  /** How much of each source is used. */
  sourceUse: Map<string, number>;
}

/** The lines a payday can't skip: rent and spending, not savings or goals. */
const NEED_KEYS = new Set(["rent", "bills", "transport", "upkeep"]);

/**
 * Fills each line, in the plan's order, from the sources in order. Emergency
 * money is only taken as far as it is needed; anything else left over becomes
 * an "Into pots" line.
 */
export function coverPayday(lines: FlowLine[], sources: CoverSource[]): Cover {
  const left = sources.map((s) => s.amountMinor);
  const sourceUse = new Map(sources.map((s) => [s.key, 0]));
  const take = (want: number) => {
    const parts: CoveredLine["parts"] = [];
    for (let i = 0; i < sources.length && want > 0; i++) {
      const amount = Math.min(left[i], want);
      if (amount <= 0) continue;
      parts.push({ sourceKey: sources[i].key, amountMinor: amount });
      left[i] -= amount;
      want -= amount;
      sourceUse.set(sources[i].key, (sourceUse.get(sources[i].key) ?? 0) + amount);
    }
    return { parts, short: want };
  };

  const out: CoveredLine[] = [];
  for (const l of lines) {
    if (l.needMinor <= 0) continue;
    const { parts, short } = take(l.needMinor);
    out.push({ ...l, parts, uncoveredMinor: short });
  }

  // Emergency savings stay where they are unless a line needs them.
  const spareParts = sources
    .map((s, i) => ({ sourceKey: s.key, amountMinor: s.kind === "emergency" ? 0 : left[i] }))
    .filter((p) => p.amountMinor > 0);
  const spareMinor = spareParts.reduce((a, p) => a + p.amountMinor, 0);
  if (spareMinor > 0) {
    for (const p of spareParts) {
      sourceUse.set(p.sourceKey, (sourceUse.get(p.sourceKey) ?? 0) + p.amountMinor);
    }
    out.push({
      key: "spare",
      label: "Into pots",
      sub: "",
      kind: "pot",
      amountMinor: spareMinor,
      needMinor: spareMinor,
      parts: spareParts,
      uncoveredMinor: 0,
    });
  }

  return {
    lines: out,
    needMinor: out.filter((l) => NEED_KEYS.has(l.key)).reduce((a, l) => a + l.needMinor, 0),
    shortMinor: out.reduce((a, l) => a + l.uncoveredMinor, 0),
    spareMinor,
    sourceUse,
  };
}

export interface EmergencySavings {
  balanceMinor: number;
  /** A month's rent, bills, transport and upkeep. */
  monthlyCostsMinor: number;
}

/**
 * What she may count toward a short payday: client payments still expected
 * by the next payday (late ones too; not those going into the rent fund,
 * which rent already counts), oldest first, then her emergency savings.
 */
export function coverChoices({
  expected,
  rentFundId,
  nextPayday,
  emergency,
}: {
  expected: ExpectedIncome[];
  rentFundId: string;
  nextPayday: string;
  emergency: EmergencySavings;
}): CoverSource[] {
  const clients: CoverSource[] = expected
    .filter(
      (e) =>
        e.status === "expected" &&
        e.amountMinor > 0 &&
        e.expectedDate <= nextPayday &&
        !(rentFundId && e.depositFundId === rentFundId),
    )
    .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))
    .map((e) => ({
      key: e.id,
      label: e.source,
      sub: "",
      amountMinor: e.amountMinor,
      kind: "client",
      dueOn: e.expectedDate,
    }));
  if (emergency.balanceMinor <= 0) return clients;
  return [
    ...clients,
    {
      key: "emergency",
      label: "Emergency savings",
      sub: "",
      amountMinor: emergency.balanceMinor,
      kind: "emergency",
    },
  ];
}

/** Months of costs the emergency savings keep after using `useMinor`, to one decimal, rounded down. */
export function monthsLeft(emergency: EmergencySavings, useMinor: number): number {
  if (emergency.monthlyCostsMinor <= 0) return 0;
  const left = Math.max(0, emergency.balanceMinor - useMinor);
  return Math.floor((left * 10) / emergency.monthlyCostsMinor) / 10;
}
