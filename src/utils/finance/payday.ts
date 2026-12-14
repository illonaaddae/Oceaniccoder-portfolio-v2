// "I got paid": which lines of the payday plan go into a pot and which stay
// as cash to spend, and whether a month's payday has been recorded. The
// server records the salary and the deposits in one batch (recordPayday),
// under ids made from the payday's month.
import type { Fund, Txn } from "@/types/finance";
import { fundBalances } from "./ledger";
import type { PaydayPlan, PlanLineKey } from "./plan";

export interface PaydayPot {
  fundId: string;
  /** The fund's name. */
  label: string;
  amountMinor: number;
  /** What the fund holds before this payday. */
  beforeMinor: number;
  /** What the fund is filling toward (the emergency target, or the fund's own); 0 for none. */
  goalMinor: number;
}

export interface PaydayKept {
  key: PlanLineKey;
  label: string;
  amountMinor: number;
}

/**
 * The plan's lines as deposits and cash. A line goes into a pot when it has
 * an active fund; a goal's set-aside goes into each goal; two lines on one
 * fund make one pot. Anything without a fund to take it stays as cash.
 * Lines of nothing are left out.
 */
export function paydaySplit(
  plan: PaydayPlan,
  funds: Fund[],
  txns: Txn[],
): { pots: PaydayPot[]; kept: PaydayKept[] } {
  const balances = fundBalances(txns);
  const pots: PaydayPot[] = [];
  const kept: PaydayKept[] = [];
  const active = (fundId: string) => funds.find((f) => f.id === fundId && !f.archived);
  const toPot = (fundId: string, amountMinor: number, key: PlanLineKey, label: string) => {
    const fund = active(fundId);
    if (!fund) {
      kept.push({ key, label, amountMinor });
      return;
    }
    const same = pots.find((p) => p.fundId === fundId);
    if (same) {
      same.amountMinor += amountMinor;
      return;
    }
    pots.push({
      fundId,
      label: fund.name,
      amountMinor,
      beforeMinor: balances.get(fundId) ?? 0,
      goalMinor: fund.group === "emergency" ? plan.emergency.targetMinor : fund.targetMinor,
    });
  };
  for (const line of plan.lines) {
    if (line.amountMinor <= 0) continue;
    if (line.key === "setAside") {
      for (const part of line.parts ?? [])
        if (part.amountMinor > 0) toPot(part.fundId, part.amountMinor, line.key, part.label);
    } else if (line.fundId) toPot(line.fundId, line.amountMinor, line.key, line.label);
    else kept.push({ key: line.key, label: line.label, amountMinor: line.amountMinor });
  }
  return { pots, kept };
}

/** The id the server gives a payday's salary; its deposits add "-1", "-2", … */
export const paydayTxnId = (month: string) => `payday-${month}`;

/** A month's recorded payday, or null when it hasn't been recorded. */
export function paydayRecord(
  txns: Txn[],
  month: string,
): { income: Txn | null; deposits: Txn[]; depositedMinor: number } | null {
  const id = paydayTxnId(month);
  const parts = txns.filter((t) => t.id === id || t.id.startsWith(`${id}-`));
  if (!parts.length) return null;
  const deposits = parts.filter((t) => t.id !== id);
  return {
    income: parts.find((t) => t.id === id) ?? null,
    deposits,
    depositedMinor: deposits.reduce((acc, t) => acc + t.amountMinor, 0),
  };
}
