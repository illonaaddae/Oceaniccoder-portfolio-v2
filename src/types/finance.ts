// Personal finance records, as /api/finance returns them. Amounts are integer
// pesewas (minor units). Balances are never stored; see utils/finance/ledger.ts.

export type FundGroup = "wealth" | "emergency" | "rent" | "goal";

export type TxnType =
  "income" | "expense" | "deposit" | "withdrawal" | "transfer" | "fund_spend" | "opening";

interface Stamped {
  id: string;
  scope: "me";
  createdAt: string;
  updatedAt: string;
}

export interface FundItem {
  id: string;
  name: string;
  budgetMinor: number;
  ceilingMinor: number;
  boughtMinor: number | null;
  boughtOn: string;
}

export interface Fund extends Stamped {
  kind: "fund";
  name: string;
  group: FundGroup;
  targetMinor: number;
  targetDate: string;
  monthlyMinor: number;
  institution: string;
  notes: string;
  archived: boolean;
  sort: number;
  items: FundItem[];
}

export interface Txn extends Stamped {
  kind: "txn";
  type: TxnType;
  date: string;
  amountMinor: number;
  fundId: string;
  toFundId: string;
  category: string;
  note: string;
}

export interface BudgetLine {
  id: string;
  label: string;
  amountMinor: number;
  /** Set when the line is a saving into a fund rather than spending. */
  fundId: string;
}

export interface Budget extends Stamped {
  kind: "budget";
  /** First month this plan applies to, "YYYY-MM". It runs until a later plan starts. */
  month: string;
  netIncomeMinor: number;
  lines: BudgetLine[];
}

export type ExpectedStatus = "expected" | "received" | "cancelled";

export interface ExpectedIncome extends Stamped {
  kind: "expected";
  source: string;
  amountMinor: number;
  expectedDate: string;
  note: string;
  depositFundId: string;
  status: ExpectedStatus;
  receivedOn?: string;
  /** What actually arrived, which can differ from `amountMinor`. */
  receivedMinor?: number | null;
  receivedTxnIds: string[];
}

export interface SalaryEntry {
  /** First month this take-home salary applies to, "YYYY-MM". */
  from: string;
  amountMinor: number;
}

/** The payday plan's settings. One record, id "profile". */
export interface Profile extends Stamped {
  kind: "profile";
  /** Oldest first; a month uses the latest entry whose `from` is on or before it. */
  salaries: SalaryEntry[];
  /** Day of the month, 1 to 31; a shorter month uses its last day. */
  payday: number;
  savingsSharePct: number;
  /** The emergency funds' target, in months of living costs. */
  emergencyMonths: number;
  /** The short-term pot's share of what is invested; the rest is long-term. */
  shortTermSharePct: number;
  /** Used until about two months of spending have been recorded. */
  startTransportMinor: number;
  startUpkeepMinor: number;
  /** The expense category that counts as transport; every other one is upkeep. */
  transportCategory: string;
  rentFundId: string;
  shortTermFundId: string;
  longTermFundId: string;
}

/** The four lines of the payday plan the owner can change for a month. */
export interface PlanOverrides {
  rentMinor?: number;
  transportMinor?: number;
  upkeepMinor?: number;
  savingsMinor?: number;
}

/** One month's changes to the suggested split, id "plan-YYYY-MM". */
export interface PlanMonth extends Stamped {
  kind: "plan";
  month: string;
  overrides: PlanOverrides;
}

export interface FinanceData {
  funds: Fund[];
  txns: Txn[];
  budgets: Budget[];
  expected: ExpectedIncome[];
  /** Null until the payday plan is set up. */
  profile: Profile | null;
  plans: PlanMonth[];
  /**
   * The ledger version this data was read at, sent back with every write so a
   * write from a screen that is behind the ledger is refused. Null before the
   * first write ever made.
   */
  version: string | null;
}

/**
 * Sent by an edit form that replaces a record: the record's `updatedAt` when
 * the form opened. The server refuses the save if the record changed since.
 */
interface OpenedOn {
  expectedUpdatedAt?: string;
}

export type FundInput = Omit<Fund, keyof Stamped | "kind"> & { id?: string } & OpenedOn;
export type TxnInput = Pick<
  Txn,
  "type" | "date" | "amountMinor" | "fundId" | "toFundId" | "category" | "note"
>;
export type BudgetInput = Pick<Budget, "month" | "netIncomeMinor" | "lines"> &
  OpenedOn & {
    /** The editor saw no plan for this month when it opened. */
    expectNew?: true;
  };
export type ExpectedInput = Pick<
  ExpectedIncome,
  "source" | "amountMinor" | "expectedDate" | "note" | "depositFundId"
> & { id?: string } & OpenedOn;
/** A fund Plan settings creates in the same save; the slot decides its kind. */
export interface NewPlanFund {
  name: string;
  /** Rent only: the year's rent and the renewal date. */
  targetMinor?: number;
  targetDate?: string;
}
export type NewPlanFunds = Partial<
  Record<"rent" | "emergency" | "shortTerm" | "longTerm", NewPlanFund>
>;
export type ProfileInput = Omit<Profile, keyof Stamped | "kind"> &
  OpenedOn & { newFunds?: NewPlanFunds };
export type PlanMonthInput = Pick<PlanMonth, "month" | "overrides">;
