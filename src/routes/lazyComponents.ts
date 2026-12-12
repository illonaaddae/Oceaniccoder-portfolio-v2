import { lazyWithReload } from "@/utils/lazyWithReload";

// Every route is code-split.
//
// lazyWithReload (not React.lazy) so a tab left open across a deploy recovers by
// itself instead of dropping the visitor on "Something went wrong" — the old
// chunk hash it still points at was deleted by the deploy. See the helper for
// the full explanation.

/** The site: every page outside the dashboard and the client documents. */
const RedesignApp = lazyWithReload("RedesignApp", () => import("@/redesign/RedesignApp"));
/** The older frame around the dashboard and the client documents. */
const AppShell = lazyWithReload("AppShell", () => import("@/AppShell"));
const AdminDashboard = lazyWithReload(
  "AdminDashboard",
  () => import("@/components/AdminDashboard"),
);
const PaymentPage = lazyWithReload("PaymentPage", () => import("@/components/Payment/PaymentPage"));
const QuotePage = lazyWithReload("QuotePage", () => import("@/components/Quote/QuotePage"));
const CheckoutPage = lazyWithReload(
  "CheckoutPage",
  () => import("@/components/Quote/CheckoutPage"),
);
const PaidPage = lazyWithReload("PaidPage", () => import("@/components/Quote/PaidPage"));
const StageInvoicePage = lazyWithReload(
  "StageInvoicePage",
  () => import("@/components/Quote/StageInvoicePage"),
);
const ReceiptPage = lazyWithReload("ReceiptPage", () => import("@/components/Quote/ReceiptPage"));
const MaintenancePlanPage = lazyWithReload(
  "MaintenancePlanPage",
  () => import("@/components/MaintenancePlan/MaintenancePlanPage"),
);

/**
 * Route chunks worth warming on idle, so an open tab already holds them in the
 * module registry before a deploy deletes the files they point at. See
 * prefetchRoutes for the reasoning.
 *
 * Visitor routes only. The admin bundle is the largest chunk in the build and is
 * useless to the visitors who make up nearly all traffic, so it is left out —
 * lazyWithReload still covers it.
 */
export const PREFETCHABLE_ROUTES: (() => Promise<unknown>)[] = [
  // Ordered by how costly the failure is: losing a payment matters more than a
  // slow article.
  () => import("@/components/Payment/PaymentPage"),
  () => import("@/components/Quote/QuotePage"),
  () => import("@/redesign/RedesignApp"),
  () => import("@/redesign/code/CodeBlogPost"),
];

export {
  RedesignApp,
  AppShell,
  AdminDashboard,
  PaymentPage,
  QuotePage,
  CheckoutPage,
  PaidPage,
  StageInvoicePage,
  ReceiptPage,
  MaintenancePlanPage,
};
