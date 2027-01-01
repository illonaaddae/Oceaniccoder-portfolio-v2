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
  /** Goals only: 1 high, 2 normal (the default), 3 low. Higher is funded first and cut last. */
  priority?: GoalPriority;
  /** Goals only: yearly price rise, 0 to 30, that a dated target grows by. 0 or unset is off. */
  inflationPct?: number;
}

export type GoalPriority = 1 | 2 | 3;

export interface Txn extends Stamped {
  kind: "txn";
  type: TxnType;
  date: string;
  amountMinor: number;
  fundId: string;
  toFundId: string;
  category: string;
  note: string;
  /** On a rent payment from Record rent paid: the goal it rolled over, which deleting it puts back. */
  rentRollover?: {
    fromDate: string;
    fromTargetMinor: number;
    toDate: string;
    toTargetMinor: number;
  };
}

/**
 * A bill: fixed (an amount due on a day of the month) or prepaid (a monthly
 * limit for top-ups such as ECG power, water, data or airtime). Expenses in
 * its category pay it.
 */
export interface Bill extends Stamped {
  kind: "bill";
  name: string;
  type: "fixed" | "prepaid";
  amountMinor: number;
  /** 1 to 31 for a fixed bill (a shorter month uses its last day); 0 for prepaid. */
  dueDay: number;
  category: string;
  archived: boolean;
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

export type PotRole =
  | "rent" // paid into the rent fund (payday line "rent")
  | "emergency" // into the emergency fund until its target (line "savings")
  | "bills" // light, internet, water (line "bills")
  | "transport" // line "transport"
  | "upkeep" // market, family, everyday spending (line "upkeep")
  | "personal" // money for her (line "upkeep")
  | "goal" // a sinking fund such as personal care and household (line "setAside")
  | "invest"; // T-bills and the like (lines "shortTerm" / "longTerm")

export type PotLocation = "achieve" | "bank" | "cash" | "momo";

export interface MoneyPot {
  /** Slug, unique in the plan. */
  id: string;
  name: string;
  role: PotRole;
  monthlyMinor: number;
  location: PotLocation;
  /** "" or a fund it is paid into (rent, emergency, goal, invest). */
  fundId: string;
  /** 0 = none. Emergency: stop at this balance. */
  targetMinor: number;
  /** "" or ISO date: when it is spent or due. */
  dueDate: string;
  /** 0 = one-off; 3 = spent every 3 months (dueDate rolls on). */
  everyMonths: number;
}

/** A monthly money plan, id "moneyplan-YYYY-MM". */
export interface MoneyPlan extends Stamped {
  kind: "moneyplan";
  /** First month it applies to, "YYYY-MM". It runs until a later plan starts. */
  startsOn: string;
  salaryMinor: number;
  /** Monthly amounts add up to salaryMinor exactly. */
  pots: MoneyPot[];
  /** Adds up to 100. */
  raiseRule: { savingsPct: number; livingPct: number; personalPct: number };
  /** 50 to 100: share of gig money after emergency that is invested. */
  gigRule: { investPct: number };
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
  /**
   * Set on a client payment brought in from the site's quotes and invoices:
   * `stage:<quoteId>:<stageId>` or `invoice:<invoiceId>`; "" or absent on an
   * entry typed by hand. The server owns these link fields.
   */
  linkKey?: string;
  link?: ExpectedLink | null;
  /** The client payment's currency. A USD one counts once she enters the cedis. */
  currency?: "GHS" | "USD";
  /** A USD payment's amount in cents; null otherwise. */
  foreignMinor?: number | null;
  /** The day the site recorded the client's payment, waiting for her to confirm; "" if not. */
  sitePaidOn?: string;
  /**
   * What the site says is still owed, in cedis (null for USD). The amount
   * follows it until she changes the amount herself.
   */
  siteAmountMinor?: number | null;
  /** She changed the amount herself, so it no longer follows the site. */
  amountSetByOwner?: boolean;
  /** Cancelled because its quote was cancelled or invoice archived, not by her. */
  cancelledBySite?: boolean;
}

export type ExpectedLink =
  | { type: "stage"; quoteId: string; stageId: string; quoteNumber: string }
  | { type: "invoice"; invoiceId: string; invoiceNumber: string };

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
  /**
   * Client money not pointed at a fund: the share of what is left after rent
   * that goes to the Emergency fund until it is full. Absent on older
   * profiles, which means 50.
   */
  clientEmergencySharePct?: number;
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

/**
 * One UTC day's mid-market rates in cedis per unit, from ExchangeRate-API.
 * For following the cedi and counting USD client payments, not trading.
 */
export interface Rate {
  id: string;
  day: string;
  usd: number;
  gbp: number;
  eur: number;
  source: string;
  fetchedAt: string;
  /** When the provider's next snapshot is due; the server fetches again after it. */
  nextUpdateAt?: string;
}

export type Regulator = "BoG" | "SEC" | "NPRA" | "GSE";
export type InvestmentKind =
  "tbill" | "fixed_deposit" | "money_market" | "bond" | "unit_trust" | "mutual_fund" | "shares";

/**
 * An institution the payday brief may name: from the regulators' own lists
 * (with the page and the date it was checked), or one she added (`own`).
 */
export interface Institution {
  id: string;
  name: string;
  regulator: Regulator;
  kinds: InvestmentKind[];
  url: string;
  listUrl?: string;
  checkedOn: string;
  own?: boolean;
}

export interface InstitutionInput {
  id?: string;
  name: string;
  regulator: Regulator;
  kinds: InvestmentKind[];
  url: string;
}

/** One option in a pot, as checked on the server: on the list, with an https source and a date. */
export interface BriefOption {
  institutionId: string;
  institutionName: string;
  regulator: Regulator;
  product: string;
  kind: InvestmentKind;
  ratePct: number;
  rateAsOf: string;
  sourceUrl: string;
  providerUrl: string;
  fit: string;
  /** The smallest amount the provider takes, kept only when found on its own site. */
  minimumGhs?: number;
  minimumSourceUrl?: string;
}

/** A payday brief, written by AI (OpenAI, with web search) and kept read-only. */
export interface Brief {
  id: string;
  /** The calendar month it was written in, which the monthly cap counts. */
  month: string;
  /** The payday month its split is for; absent on none written so far, then `month`. */
  planMonth?: string;
  by: "owner" | "payday";
  createdAt: string;
  model: string;
  split: string;
  pots: { pot: "shortTerm" | "longTerm"; options: BriefOption[] }[];
  learn: { title: string; url: string }[];
  cedi: string;
  /** The pages the AI cited, shown as links. */
  sources: { title: string; uri: string }[];
}

export interface FinanceData {
  funds: Fund[];
  txns: Txn[];
  budgets: Budget[];
  expected: ExpectedIncome[];
  /** Null until the payday plan is set up. */
  profile: Profile | null;
  plans: PlanMonth[];
  moneyPlans: MoneyPlan[];
  /** Missing from data loaded before bills existed. */
  bills?: Bill[];
  /** Kept days of cedi rates, oldest first; missing from data loaded before rates existed. */
  rates?: Rate[];
  /** This month's and last month's briefs, newest first. */
  briefs?: Brief[];
  /** Briefs left this calendar month. */
  briefsLeft?: number;
  /** Why the brief can't be written (off, or no key), or null when it can. */
  briefSetup?: string | null;
  /** The institutions the brief may name. */
  institutions?: Institution[];
  /** Her banks' institution ids, in her order. Never sent to the AI. */
  myBanks?: string[];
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

export type BillInput = Pick<
  Bill,
  "name" | "type" | "amountMinor" | "dueDay" | "category" | "archived"
> & {
  id?: string;
} & OpenedOn;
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
export type MoneyPlanInput = Pick<
  MoneyPlan,
  "startsOn" | "salaryMinor" | "pots" | "raiseRule" | "gigRule"
> &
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
