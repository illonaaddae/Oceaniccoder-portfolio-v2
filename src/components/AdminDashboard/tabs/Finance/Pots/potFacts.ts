// What a pot's tile and money drawer show, worked out once: its shelf, what
// it fills toward, how full it is, what the payday puts in, and the quick
// amounts the drawer offers.
import type { Fund, FundGroup } from "@/types/finance";
import { inflatedTarget } from "@/utils/finance/plan";
import { formatMinor } from "@/utils/quoteMath";

export type Shelf = "must" | "wealth" | "goal";

export const SHELVES: { key: Shelf; label: string }[] = [
  { key: "must", label: "Must-haves" },
  { key: "wealth", label: "Wealth" },
  { key: "goal", label: "Goals" },
];

export const shelfOf = (group: FundGroup): Shelf =>
  group === "rent" || group === "emergency" ? "must" : group === "wealth" ? "wealth" : "goal";

export interface PotFacts {
  balanceMinor: number;
  /** What it fills toward: the target (a goal's with inflation), emergency's months of costs; 0 for none. */
  goalMinor: number;
  /** How full the gauge is, 0 to 1. */
  fill: number;
  /** What the next payday puts in; 0 for nothing. */
  perPaydayMinor: number;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function potFacts(
  fund: Fund,
  {
    balanceMinor,
    perPaydayMinor,
    emergencyTargetMinor,
    biggestWealthMinor,
    today,
  }: {
    balanceMinor: number;
    perPaydayMinor: number;
    emergencyTargetMinor: number;
    /** The biggest wealth balance, so wealth pots without a target compare with each other. */
    biggestWealthMinor: number;
    today: string;
  },
): PotFacts {
  const goalMinor =
    fund.group === "emergency"
      ? emergencyTargetMinor
      : fund.group === "goal"
        ? inflatedTarget(fund, today)
        : fund.targetMinor;
  const against = goalMinor > 0 ? goalMinor : fund.group === "wealth" ? biggestWealthMinor : 0;
  return {
    balanceMinor,
    goalMinor,
    fill: against > 0 ? clamp(balanceMinor / against) : 0,
    perPaydayMinor,
  };
}

export type MoveMode = "add" | "take" | "move";

const whole = (minor: number) => formatMinor(minor, "GH₵").replace(/\.00$/, "");

/** The amounts one press fills in. */
export function moveAmounts(
  mode: MoveMode,
  { balanceMinor, goalMinor, perPaydayMinor }: Omit<PotFacts, "fill">,
): { label: string; minor: number }[] {
  if (mode === "add") {
    const out: { label: string; minor: number }[] = [];
    if (perPaydayMinor > 0)
      out.push({ label: `${whole(perPaydayMinor)} · plan`, minor: perPaydayMinor });
    out.push({ label: whole(10000), minor: 10000 }, { label: whole(50000), minor: 50000 });
    if (goalMinor > balanceMinor)
      out.push({
        label: `Fill it · ${whole(goalMinor - balanceMinor)}`,
        minor: goalMinor - balanceMinor,
      });
    return out;
  }
  if (balanceMinor <= 0) return [];
  return [
    ...[10000, 50000].filter((m) => m < balanceMinor).map((m) => ({ label: whole(m), minor: m })),
    { label: `All · ${whole(balanceMinor)}`, minor: balanceMinor },
  ];
}
