import type { ClientPlan } from "./maintenancePlan";
import { quoteAdmin } from "./quotes";

/**
 * The admin Maintenance tab: client maintenance plans, through
 * /api/quote-admin (api/quote-admin/planActions.js). Plans never carry the
 * card authorization; the owner sees the client's email.
 */

export type AdminPlan = ClientPlan & {
  clientEmail: string | null;
  charging?: number | null;
  invoicedPeriod?: number | null;
};

export interface PlanRow {
  quoteId: string;
  quoteNumber: string;
  title: string;
  clientName: string;
  /** The quote's current plan; false for an ended plan kept for its payments. */
  current: boolean;
  /** The day the next unpaid period is due, for an open plan. */
  nextOn: string | null;
  /** An unpaid plan stops on this day. */
  stopsOn: string | null;
  plan: AdminPlan;
}

export type BillingState = "on" | "off" | "invalid";

export interface PlanPayment {
  id: string;
  period: number;
  invoiceNumber?: string;
  amountMinor: number;
  currency: string;
  method: string;
  status: string;
  paystackReference: string;
  bankReference?: string;
  paidAt?: string;
  createdAt?: string;
  note?: string | null;
  automatic?: boolean;
  manual?: boolean;
}

export interface PlanEvent {
  at: string;
  text: string;
}

export interface PlanDetail {
  row: PlanRow;
  payments: PlanPayment[];
  events: PlanEvent[];
  emailed?: boolean;
}

export type ManualMethod = "bank" | "momo" | "cash";

/** Which plan an action is about. */
export interface PlanKey {
  quoteId: string;
  planRecordId: string;
}

export const listPlans = () => quoteAdmin<{ billing: BillingState; rows: PlanRow[] }>("listPlans");
export const planDetail = (key: PlanKey) => quoteAdmin<PlanDetail>("planDetail", { ...key });
export const cancelPlanAdmin = (key: PlanKey) => quoteAdmin<PlanDetail>("planCancel", { ...key });
export const sendPlanLink = (key: PlanKey) => quoteAdmin<PlanDetail>("planSendLink", { ...key });
export const markPlanPaid = (
  key: PlanKey,
  body: { method: ManualMethod; reference: string; note?: string },
) => quoteAdmin<PlanDetail>("planMarkPaid", { ...key, ...body });
