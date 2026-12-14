// Where this payday's money comes from, line by line: the salary first, then
// anything she chooses to count (a client payment due around payday, or
// emergency savings). Nothing here records money; it only shows whether the
// payday is covered and from what.
import type { ExpectedIncome, Rate } from "@/types/finance";
import { cedisFor } from "@/utils/finance/plan";
import { NEEDS, type FlowLine } from "./flowLines";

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
    needMinor: out.filter((l) => NEEDS.has(l.key)).reduce((a, l) => a + l.needMinor, 0),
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
  rates,
  rentFundId,
  nextPayday,
  emergency,
}: {
  expected: ExpectedIncome[];
  /** For a USD payment with no cedi amount yet, as Coming up values it. */
  rates?: Rate[];
  rentFundId: string;
  nextPayday: string;
  emergency: EmergencySavings;
}): CoverSource[] {
  const clients: CoverSource[] = expected
    // A stage paid on the site before it fell due has only its paid date;
    // one with no date at all can't be counted on for this payday.
    .map((e) => ({
      e,
      due: e.expectedDate || e.sitePaidOn || "",
      amountMinor: cedisFor(e, rates).amountMinor,
    }))
    .filter(
      ({ e, due, amountMinor }) =>
        e.status === "expected" &&
        amountMinor > 0 &&
        due !== "" &&
        due <= nextPayday &&
        !(rentFundId && e.depositFundId === rentFundId),
    )
    .sort((a, b) => a.due.localeCompare(b.due))
    .map(({ e, due, amountMinor }) => ({
      key: e.id,
      label: e.source,
      sub: e.sitePaidOn ? "Paid on the site" : "",
      amountMinor,
      kind: "client" as const,
      dueOn: due,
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
