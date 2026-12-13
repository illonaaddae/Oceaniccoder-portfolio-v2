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

// Nothing is warmed ahead of time. The site's pages already hold RedesignApp;
// the article chunk (markdown and code highlighting) and the client pages
// (quote, invoice payment) cost every visitor a download they mostly never
// use, and clients reach their pages from an emailed link, a fresh load.
// lazyWithReload recovers a tab left open across a deploy.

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
