import React from "react";
import { Route } from "react-router-dom";
import LoadingSpinner from "@/components/LoadingSpinner";
import { QuoteRouteFallback } from "@/components/Quote/QuoteShell";
import {
  PaymentPage,
  QuotePage,
  CheckoutPage,
  PaidPage,
  StageInvoicePage,
  ReceiptPage,
  MaintenancePlanPage,
} from "./lazyComponents";

const Fallback = () => <LoadingSpinner />;

/**
 * The client documents: quotes, invoice pay pages, receipts and maintenance
 * plans, each in its own frame (QuoteShell). The site's pages live in
 * src/redesign/RedesignApp.tsx.
 */
const publicRoutes = (
  <>
    <Route
      path="/pay/:invoiceNumber"
      element={
        <React.Suspense fallback={<Fallback />}>
          <PaymentPage />
        </React.Suspense>
      }
    />
    <Route
      path="/q/:token"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <QuotePage />
        </React.Suspense>
      }
    />
    <Route
      path="/plan/:quoteId"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <MaintenancePlanPage />
        </React.Suspense>
      }
    />
    <Route
      path="/q/:token/pay/:stageId"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <CheckoutPage />
        </React.Suspense>
      }
    />
    <Route
      path="/q/:token/paid"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <PaidPage />
        </React.Suspense>
      }
    />
    <Route
      path="/q/:token/invoice/:stageId"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <StageInvoicePage />
        </React.Suspense>
      }
    />
    <Route
      path="/receipt/:reference"
      element={
        <React.Suspense fallback={<QuoteRouteFallback />}>
          <ReceiptPage />
        </React.Suspense>
      }
    />
  </>
);

export default publicRoutes;
