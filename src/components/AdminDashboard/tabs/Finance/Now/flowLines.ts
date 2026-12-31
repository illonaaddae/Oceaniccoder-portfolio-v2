// The payday flow's branches: the plan's lines as Now draws them. Goals set
// aside become a branch each, and the two investment pots one Invest branch.
import type { Bill, Fund, Txn } from "@/types/finance";
import { fundBalances } from "@/utils/finance/ledger";
import type { PaydayPlan } from "@/utils/finance/plan";
import { cedis } from "../ui";

export interface FlowLine {
  key: string;
  label: string;
  amountMinor: number;
  /**
   * What the line asks for. Rent and spending keep their full need even when
   * the salary can't cover them; pots ask for what the plan gives them.
   */
  needMinor: number;
  /** A line about where it stands, such as "now 9,000 of 10,800". */
  sub: string;
  /** Saved into a pot, or kept as cash to spend. */
  kind: "pot" | "spend";
}

/** "GH₵ 9,000.00" → "9,000": short figures for the branch notes. */
const short = (minor: number) =>
  cedis(minor)
    .replace(/^GH₵\s?/, "")
    .replace(/\.00$/, "");

/** "2027-01-29" → "29 Jan". */
const dayMonth = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Lines a payday can't skip: rent and spending, not savings or goals. The plan never cuts rent or bills, only the rest. */
export const NEEDS: ReadonlySet<string> = new Set(["rent", "bills", "transport", "upkeep"]);

/** One decimal, without a trailing ".0". */
const oneDecimal = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function flowLines(
  plan: PaydayPlan,
  funds: Fund[],
  txns: Txn[],
  bills: Bill[],
  emergencyGoalMonths: number,
): FlowLine[] {
  const balances = fundBalances(txns);
  const out: FlowLine[] = [];
  const startingFigure = plan.basedOnMonths < 2;
  for (const l of plan.lines) {
    if (l.key === "shortTerm" || l.key === "longTerm") continue;
    // A cut spending line still needs its full amount; a cut pot just gets less.
    const needMinor = NEEDS.has(l.key) ? (l.reducedFromMinor ?? l.amountMinor) : l.amountMinor;
    if (needMinor <= 0) continue;
    switch (l.key) {
      case "rent": {
        const rent = plan.rent;
        out.push({
          key: l.key,
          label: l.label,
          amountMinor: l.amountMinor,
          needMinor,
          sub: rent
            ? `now ${short(rent.balanceMinor)} of ${short(rent.targetMinor)}${rent.renewsOn ? ` · renews ${dayMonth(rent.renewsOn)}` : ""}`
            : "",
          kind: "pot",
        });
        break;
      }
      case "bills":
        out.push({
          key: l.key,
          label: "Bills",
          amountMinor: l.amountMinor,
          needMinor,
          sub: bills
            .filter((b) => !b.archived)
            .map((b) => b.name)
            .slice(0, 3)
            .join(", "),
          kind: "spend",
        });
        break;
      case "transport":
      case "upkeep":
        out.push({
          key: l.key,
          label: l.label,
          amountMinor: l.amountMinor,
          needMinor,
          sub: startingFigure
            ? "starting figure"
            : `average of the last ${plan.basedOnMonths} months`,
          kind: "spend",
        });
        break;
      case "savings":
        out.push({
          key: l.key,
          label: l.fundId ? "Emergency" : "Savings",
          amountMinor: l.amountMinor,
          needMinor,
          sub:
            plan.emergency.targetMinor > 0
              ? `now ${oneDecimal(plan.emergency.monthsCovered)} of ${emergencyGoalMonths} months`
              : "",
          kind: l.fundId ? "pot" : "spend",
        });
        break;
      case "setAside": {
        for (const p of l.parts ?? []) {
          if (p.amountMinor <= 0) continue;
          const fund = funds.find((f) => f.id === p.fundId);
          const target = fund?.targetMinor ?? 0;
          out.push({
            key: `goal-${p.fundId}`,
            label: p.label,
            amountMinor: p.amountMinor,
            needMinor: p.amountMinor,
            sub:
              target > 0
                ? `now ${short(balances.get(p.fundId) ?? 0)} of ${short(target)}`
                : `now ${short(balances.get(p.fundId) ?? 0)}`,
            kind: "pot",
          });
        }
        // A monthly plan's goal pot with no fund yet stays as cash.
        const unplacedMinor = l.pots
          ? l.amountMinor - (l.parts ?? []).reduce((acc, p) => acc + p.amountMinor, 0)
          : 0;
        if (unplacedMinor > 0)
          out.push({
            key: "setAside-cash",
            label: l.label,
            amountMinor: unplacedMinor,
            needMinor: unplacedMinor,
            sub: "no fund set",
            kind: "spend",
          });
        break;
      }
    }
  }
  // As the payday records it: an investment line with no active pot to take
  // it stays as cash, so it isn't drawn going into a pot.
  const invest = (key: "shortTerm" | "longTerm") => {
    const line = plan.lines.find((l) => l.key === key);
    if (!line || line.amountMinor <= 0) return { pot: 0, cash: 0 };
    const active = (fundId: string) => funds.some((f) => f.id === fundId && !f.archived);
    // A monthly plan's investing goes pot by pot, as the payday records it.
    if (line.pots && !line.overridden) {
      const pot = line.pots.reduce((acc, p) => acc + (active(p.fundId) ? p.amountMinor : 0), 0);
      return { pot, cash: line.amountMinor - pot };
    }
    return active(line.fundId)
      ? { pot: line.amountMinor, cash: 0 }
      : { pot: 0, cash: line.amountMinor };
  };
  const shortTerm = invest("shortTerm");
  const longTerm = invest("longTerm");
  if (shortTerm.pot + longTerm.pot > 0)
    out.push({
      key: "invest",
      label: "Invest",
      amountMinor: shortTerm.pot + longTerm.pot,
      needMinor: shortTerm.pot + longTerm.pot,
      sub: [
        shortTerm.pot > 0 && `short-term ${short(shortTerm.pot)}`,
        longTerm.pot > 0 && `long-term ${short(longTerm.pot)}`,
      ]
        .filter(Boolean)
        .join(" · "),
      kind: "pot",
    });
  const unplaced = shortTerm.cash + longTerm.cash;
  if (unplaced > 0)
    out.push({
      key: "unplaced",
      label: "Stays as cash",
      amountMinor: unplaced,
      needMinor: unplaced,
      sub: "no investment pot set",
      kind: "spend",
    });
  return out;
}
