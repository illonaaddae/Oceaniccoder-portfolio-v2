// "I got paid": which lines of the payday plan go into a pot and which stay
// as cash to spend, and whether a month's payday has been recorded. The
// server records the salary and the deposits in one batch (recordPayday),
// under ids made from the payday's month.
import type { Fund, Profile, Txn } from "@/types/finance";
import { addMonths, fundBalances, monthOf } from "./ledger";
import { paydayOn, type PaydayPlan, type PlanLineKey } from "./plan";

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
 * fund make one pot; a monthly plan's line goes pot by pot. Anything without
 * a fund to take it stays as cash.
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
    // A monthly plan's line goes pot by pot, unless the month changed its amount.
    if (line.pots && !line.overridden) {
      let cashMinor = 0;
      for (const pot of line.pots) {
        if (pot.amountMinor <= 0) continue;
        if (active(pot.fundId)) toPot(pot.fundId, pot.amountMinor, line.key, pot.name);
        else cashMinor += pot.amountMinor;
      }
      if (cashMinor > 0) kept.push({ key: line.key, label: line.label, amountMinor: cashMinor });
    } else if (line.key === "setAside") {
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

/** Days a passed payday that isn't recorded stays on Now. */
export const PAYDAY_GRACE_DAYS = 10;
/** Days a recorded payday stays on Now, with Undo. */
const RECORDED_DAYS = 2;

const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** A salary recorded by hand (Money in, Salary) within the grace days around the payday. */
function salaryByHand(txns: Txn[], payday: string): boolean {
  return txns.some(
    (t) =>
      t.type === "income" &&
      !t.id.startsWith("payday-") &&
      t.category.trim().toLowerCase() === "salary" &&
      Math.abs(daysFrom(payday, t.date)) <= PAYDAY_GRACE_DAYS,
  );
}

/**
 * The payday Now is about: last month's or this month's while it waits to
 * be recorded (up to 10 days late) or was just recorded (2 days from the
 * later of the payday and the recording, for Undo);
 * otherwise this month's until it comes, then next month's.
 */
export function paydayMonth(profile: Pick<Profile, "payday">, txns: Txn[], today: string): string {
  const cur = monthOf(today);
  const stillOpen = (month: string) => {
    const day = paydayOn(profile as Profile, month);
    if (day > today) return false;
    const late = daysFrom(day, today);
    const record = paydayRecord(txns, month);
    if (record) {
      // Counted from the later of the payday and the day it was recorded,
      // so a payday recorded late still shows its Undo.
      const recordedOn = (record.income ?? record.deposits[0])?.createdAt.slice(0, 10) ?? day;
      return daysFrom(recordedOn > day ? recordedOn : day, today) <= RECORDED_DAYS;
    }
    return !salaryByHand(txns, day) && late <= PAYDAY_GRACE_DAYS;
  };
  const prev = addMonths(cur, -1);
  if (stillOpen(prev)) return prev;
  if (paydayOn(profile as Profile, cur) >= today) return cur;
  return stillOpen(cur) ? cur : addMonths(cur, 1);
}

/**
 * The pots' starting amounts for a salary: in the plan's order, each gets
 * what the plan asks while the salary lasts. When rent needs more than the
 * salary, rent takes it all and the rest start at nothing.
 */
export function fitPots(pots: PaydayPot[], salaryMinor: number): PaydayPot[] {
  let left = Math.max(0, salaryMinor);
  return pots.map((p) => {
    const amountMinor = Math.min(p.amountMinor, left);
    left -= amountMinor;
    return { ...p, amountMinor };
  });
}
