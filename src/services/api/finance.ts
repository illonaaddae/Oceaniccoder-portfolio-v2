import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "./adminHeaders";
import type {
  Bill,
  BillInput,
  Brief,
  Institution,
  InstitutionInput,
  ExpectedIncome,
  ExpectedInput,
  FinanceData,
  Fund,
  FundInput,
  MoneyPlan,
  MoneyPlanInput,
  PlanMonth,
  PlanMonthInput,
  Profile,
  ProfileInput,
  Txn,
  TxnInput,
} from "@/types/finance";

export class FinanceApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "FinanceApiError";
    this.status = status;
  }
}

/** One admin-only action on /api/finance. */
async function call<T>(action: string, input: object = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl("/api/finance"), {
      method: "POST",
      headers: await adminHeaders(),
      body: JSON.stringify({ action, ...input }),
    });
  } catch {
    throw new FinanceApiError("Couldn't reach the server. Check your connection and try again.", 0);
  }
  let body: { error?: string };
  try {
    body = await res.json();
  } catch {
    throw new FinanceApiError(`Unexpected response from the server (${res.status}).`, res.status);
  }
  if (!res.ok) throw new FinanceApiError(body.error || "Something went wrong.", res.status);
  return body as T;
}

/** The `version` from the list the screen was loaded from; see FinanceData. */
type Version = string | null;

export const financeApi = {
  list: () => call<FinanceData>("list"),
  /** Writes the month's next brief; outside the ledger version, so it needs none. */
  writeBrief: () => call<{ brief: Brief; left: number }>("writeBrief"),
  saveInstitution: (institution: InstitutionInput, version: Version) =>
    call<{ institution: Institution }>("saveInstitution", { ...institution, version }),
  deleteInstitution: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteInstitution", { id, version }),
  saveMyBanks: (bankIds: string[], version: Version) =>
    call<{ myBanks: string[] }>("saveMyBanks", { bankIds, version }),
  saveBill: (bill: BillInput, version: Version) =>
    call<{ bill: Bill }>("saveBill", { ...bill, version }),
  deleteBill: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteBill", { id, version }),
  saveFund: (fund: FundInput, version: Version) =>
    call<{ fund: Fund }>("saveFund", { ...fund, version }),
  deleteFund: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteFund", { id, version }),
  addTxn: (txn: TxnInput, version: Version) => call<{ txn: Txn }>("addTxn", { ...txn, version }),
  deleteTxn: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteTxn", { id, version }),
  saveExpected: (expected: ExpectedInput, version: Version) =>
    call<{ expected: ExpectedIncome }>("saveExpected", { ...expected, version }),
  setExpectedStatus: (id: string, status: "expected" | "cancelled", version: Version) =>
    call<{ expected: ExpectedIncome }>("setExpectedStatus", { id, status, version }),
  receiveExpected: (
    input: {
      id: string;
      amountMinor: number;
      date: string;
      depositFundId: string;
      category?: string;
      /** Shares it between funds (with depositFundId ""); the rest stays as cash. */
      splits?: { fundId: string; amountMinor: number }[];
    },
    version: Version,
  ) => call<{ expected: ExpectedIncome; txns: Txn[] }>("receiveExpected", { ...input, version }),
  saveProfile: (profile: ProfileInput, version: Version) =>
    call<{ profile: Profile; funds: Fund[] }>("saveProfile", { ...profile, version }),
  /** Rent paid from the rent fund; its renewal moves a year ahead with next year's rent. */
  payRent: (
    input: {
      amountMinor: number;
      date: string;
      nextTargetMinor: number;
      /** The rent fund's updatedAt when the form opened. */
      expectedUpdatedAt: string;
    },
    version: Version,
  ) => call<{ txn: Txn; fund: Fund }>("payRent", { ...input, version }),
  /** The salary and every deposit into a pot, in one batch; once per payday month. */
  recordPayday: (
    input: {
      month: string;
      amountMinor: number;
      date: string;
      deposits: { fundId: string; amountMinor: number }[];
    },
    version: Version,
  ) => call<{ txns: Txn[] }>("recordPayday", { ...input, version }),
  /** Cash on hand into pots: every deposit in one batch. */
  splitCash: (
    input: { date: string; deposits: { fundId: string; amountMinor: number }[] },
    version: Version,
  ) => call<{ txns: Txn[] }>("splitCash", { ...input, version }),
  /** Takes a recorded payday back out, salary and deposits together. */
  undoPayday: (month: string, version: Version) =>
    call<{ deleted: string[] }>("undoPayday", { month, version }),
  savePlanMonth: (plan: PlanMonthInput, version: Version) =>
    call<{ plan: PlanMonth }>("savePlanMonth", { ...plan, version }),
  saveMoneyPlan: (plan: MoneyPlanInput, version: Version) =>
    call<{ moneyPlan: MoneyPlan }>("saveMoneyPlan", { ...plan, version }),
  deleteMoneyPlan: (id: string, version: Version) =>
    call<{ deleted: string }>("deleteMoneyPlan", { id, version }),
  /** Brings new client payments from the site's quotes and invoices into Expected. */
  syncClientPayments: () =>
    call<{ created: number; updated: number }>("syncClientPayments", { version: null }),
  linkExpected: (id: string, importedId: string, version: Version) =>
    call<{ expected: ExpectedIncome; deleted: string }>("linkExpected", {
      id,
      importedId,
      version,
    }),
  unreceiveExpected: (id: string, version: Version) =>
    call<{ expected: ExpectedIncome }>("unreceiveExpected", { id, version }),
};
