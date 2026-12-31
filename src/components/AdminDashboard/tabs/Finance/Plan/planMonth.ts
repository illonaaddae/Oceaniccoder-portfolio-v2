import type { FinanceData } from "@/types/finance";
import { currentMonth } from "@/utils/finance/ledger";
import { nextPaydayMonth } from "@/utils/finance/plan";

/** The month the Plan view shows and the plan drawer edits: the next payday's. */
export const planMonthOf = (data: FinanceData, today: string) =>
  data.profile ? nextPaydayMonth(data.profile, today) : currentMonth();
