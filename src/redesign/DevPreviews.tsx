import { Navigate, Route, Routes } from "react-router-dom";
import ShareCard from "./code/preview/ShareCard";
import CheckoutPreview from "./pay/CheckoutPreview";
import QuotePreview from "./pay/QuotePreview";
import ReceiptPreview from "./pay/ReceiptPreview";
import InvoicePreview from "./pay/InvoicePreview";
import InvoicePayPreview from "./pay/InvoicePayPreview";
import PlanPreview from "./plan/PlanPreview";
import PaidPreview from "./pay/PaidPreview";

/**
 * Design previews of the client pages, with sample data: nothing is charged
 * or saved. Mounted at /new/* in development only (RedesignApp), so none of
 * them ships.
 */
export default function DevPreviews() {
  return (
    <Routes>
      <Route path="pay-preview" element={<CheckoutPreview />} />
      <Route path="quote-preview" element={<QuotePreview />} />
      <Route path="paid-preview" element={<PaidPreview />} />
      <Route path="receipt-preview" element={<ReceiptPreview />} />
      <Route path="invoice-preview" element={<InvoicePreview />} />
      <Route path="invoice-pay-preview" element={<InvoicePayPreview />} />
      <Route path="plan-preview" element={<PlanPreview />} />
      {/* The share image, drawn at 1200 × 630 to save as public/og-image.png. */}
      <Route path="share-card" element={<ShareCard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
