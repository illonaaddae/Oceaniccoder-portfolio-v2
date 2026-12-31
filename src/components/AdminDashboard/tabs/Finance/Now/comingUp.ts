// What is coming in the next few weeks, in date order: bills due, the
// payday, client and other money expected, and the rent renewal.
import type { FinanceData, Profile } from "@/types/finance";
import { billsThisMonth } from "@/utils/finance/bills";
import { addMonths, fundBalances, monthOf } from "@/utils/finance/ledger";
import { cedisFor, paydayOn, salaryFor } from "@/utils/finance/plan";
import { paydayRecord } from "@/utils/finance/payday";
import { activeMoneyPlan } from "@/utils/finance/moneyPlan";
import { cedis } from "../ui";

export interface ComingItem {
  key: string;
  date: string;
  title: string;
  sub: string;
  amountMinor: number;
  /** Money coming in, shown with a plus. */
  incoming: boolean;
  late: boolean;
  /** A USD payment still waiting for its cedis: the dollars, with amountMinor at the day's rate. */
  usdMinor?: number;
}

/** How far ahead Coming up looks, in days. */
const AHEAD_DAYS = 45;

const plusDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function comingUp(
  data: FinanceData,
  profile: Profile | null,
  paydayMonth: string | null,
  today: string,
): ComingItem[] {
  const until = plusDays(today, AHEAD_DAYS);
  const out: ComingItem[] = [];
  const thisMonth = monthOf(today);
  for (const month of [thisMonth, addMonths(thisMonth, 1)]) {
    for (const row of billsThisMonth(data.bills, data.txns, month, today).rows) {
      if (!row.dueOn || row.leftMinor === 0 || row.dueOn > until) continue;
      // Next month's bills are shown only once this month's are behind them.
      if (month !== thisMonth && row.dueOn < today) continue;
      out.push({
        key: `bill-${row.bill.id}-${month}`,
        date: row.dueOn,
        title: row.bill.name,
        sub: row.state === "overdue" ? "Bill · overdue" : "Bill",
        amountMinor: row.leftMinor,
        incoming: false,
        late: row.state === "overdue",
      });
    }
  }
  if (profile && paydayMonth && !paydayRecord(data.txns, paydayMonth)) {
    const day = paydayOn(profile, paydayMonth);
    out.push({
      key: "payday",
      date: day,
      title: "Salary",
      sub: day < today ? "Payday · not recorded" : "Payday",
      // A money plan saved for a new salary pays that salary.
      amountMinor:
        activeMoneyPlan(data.moneyPlans ?? [], paydayMonth)?.salaryMinor ??
        salaryFor(profile, paydayMonth),
      incoming: true,
      late: day < today,
    });
  }
  for (const e of data.expected) {
    const due = e.expectedDate || e.sitePaidOn || "";
    if (e.status !== "expected" || !due || due > until) continue;
    const link = e.link
      ? e.link.type === "stage"
        ? e.link.quoteNumber
        : e.link.invoiceNumber
      : "";
    out.push({
      key: `exp-${e.id}`,
      date: due,
      title: e.source,
      sub: [
        link && !e.source.includes(link) ? link : "",
        e.sitePaidOn ? "paid on the site" : due < today ? "late" : "expected",
      ]
        .filter(Boolean)
        .join(" · "),
      amountMinor: cedisFor(e, data.rates).amountMinor,
      incoming: true,
      late: due < today && !e.sitePaidOn,
      ...(e.currency === "USD" && !e.amountMinor && e.foreignMinor
        ? { usdMinor: e.foreignMinor }
        : {}),
    });
  }
  const rentFund = profile && data.funds.find((f) => f.id === profile.rentFundId && !f.archived);
  if (rentFund && rentFund.targetDate && rentFund.targetDate >= today && rentFund.targetMinor > 0) {
    const saved = fundBalances(data.txns).get(rentFund.id) ?? 0;
    const left = Math.max(0, rentFund.targetMinor - saved);
    if (rentFund.targetDate <= plusDays(today, 90))
      out.push({
        key: "rent",
        date: rentFund.targetDate,
        title: "Rent renews",
        sub: left > 0 ? `${cedis(left)} still to save` : "saved",
        amountMinor: rentFund.targetMinor,
        incoming: false,
        late: false,
      });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
