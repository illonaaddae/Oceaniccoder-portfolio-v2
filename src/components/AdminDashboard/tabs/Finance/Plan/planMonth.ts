import type { FinanceData } from "@/types/finance";
import { currentMonth } from "@/utils/finance/ledger";
import { nextPaydayMonth } from "@/utils/finance/plan";

/** The month the Plan view shows and the plan drawer edits: the next payday's. */
export const planMonthOf = (data: FinanceData, today: string) =>
  data.profile ? nextPaydayMonth(data.profile, today) : currentMonth();

/** "2027-01" → "January 2027". */
export const longMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};
