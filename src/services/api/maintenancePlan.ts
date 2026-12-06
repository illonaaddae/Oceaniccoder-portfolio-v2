import type { MaintenancePlan } from "@/types/quote";
import { call, postJson } from "./quotes";

/**
 * The client's maintenance plan page (/plan/:quoteId?s=), served by
 * /api/quote-plan. Errors are QuoteApiError, as for the quote pages.
 */

/** The quote id and its plan link signature. */
export interface PlanRef {
  id: string;
  s: string;
}

export type PlanPeriod = "month" | "year";
export type PlanMethod = "card" | "invoice";

/** The plan as the server shows it: never the card authorization or the email. */
export interface ClientPlan {
  id: string;
  seq: number;
  planId: string;
  name: string;
  period: PlanPeriod;
  amountMinor: number;
  currency: "GHS" | "USD";
  method: PlanMethod;
  status: "scheduled" | "active" | "cancelled";
  startsOn: string;
  periodsPaid: number;
  paidThrough: string | null;
  consent: { text: string; at: string; amountMinor: number } | null;
  card: { brand: string; last4: string; expMonth: string; expYear: string } | null;
  cancelAt: string | null;
  cancelledAt: string | null;
  startedAt: string | null;
  note: string | null;
  createdAt: string;
}

export interface PlanPage {
  quoteNumber: string;
  title: string;
  clientName: string;
  clientEmail: string;
  currency: "GHS" | "USD";
  plans: MaintenancePlan[];
  freeEndsAt: string;
  startsOn: string;
  plan: ClientPlan | null;
  payable: boolean;
  billing: "on" | "off";
  consentTexts: Record<string, { month: string | null; year: string | null }>;
}

export interface PlanChoice {
  planId: string;
  period: PlanPeriod;
  method: PlanMethod;
  email: string;
  consent: boolean;
}

export type PlanPaymentState = "paid" | "pending" | "failed" | "duplicate";

const refQuery = (ref: PlanRef) =>
  `id=${encodeURIComponent(ref.id)}&s=${encodeURIComponent(ref.s)}`;
const act = <T>(ref: PlanRef, body: Record<string, unknown>) =>
  call<T>("/api/quote-plan", postJson({ ...body, id: ref.id, s: ref.s }));

export async function fetchPlanPage(ref: PlanRef, { admin = false }: { admin?: boolean } = {}) {
  const { page } = await call<{ page: PlanPage }>(
    `/api/quote-plan?${refQuery(ref)}${admin ? "&admin=1" : ""}`,
  );
  return page;
}

export const choosePlan = (ref: PlanRef, choice: PlanChoice) =>
  act<{ plan: ClientPlan; payable: boolean }>(ref, { action: "choose", ...choice });

export const payPlan = (
  ref: PlanRef,
  body: { email: string; channel?: "card" | "momo"; network?: string },
) =>
  act<{ accessCode: string; authorizationUrl: string; reference: string }>(ref, {
    action: "pay",
    ...body,
  });

export const cancelPlan = (ref: PlanRef) => act<{ plan: ClientPlan }>(ref, { action: "cancel" });

export const checkPlanPayment = (ref: PlanRef, reference: string) =>
  call<{ state: PlanPaymentState }>(
    `/api/quote-plan?${refQuery(ref)}&reference=${encodeURIComponent(reference)}`,
  );
