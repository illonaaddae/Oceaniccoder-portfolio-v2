import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import QuoteShell from "@/components/Quote/QuoteShell";
import InvoicePay from "./InvoicePay";

/*
 * Design preview of the invoice pay page (/pay/:invoiceNumber) with sample
 * data. Pay pretends Paystack took the money after a moment, so the slip
 * prints. ?state=paid shows an invoice that was already paid, ?state=preview
 * the dashboard's preview. Nothing is loaded, charged or saved.
 */

const INVOICE = {
  invoiceNumber: "INV-2026-0042",
  clientName: "Ama Owusu",
  clientEmail: "ama@example.com",
  total: 1500,
  currency: "GHS",
  status: "sent",
  dueDate: "2026-12-31",
  estimatedDelivery: "2027-01-15",
};

export default function InvoicePayPreview() {
  const [params] = useSearchParams();
  const state = params.get("state");
  const [paid, setPaid] = useState(false);
  const invoice = state === "paid" ? { ...INVOICE, status: "paid" } : INVOICE;
  return (
    <QuoteShell title={`Invoice ${invoice.invoiceNumber}`}>
      <InvoicePay
        invoice={invoice}
        preview={state === "preview"}
        paid={paid}
        applePay={false}
        pay={() => new Promise((resolve) => window.setTimeout(() => resolve("paid"), 1200))}
        onPaid={() => setPaid(true)}
      />
    </QuoteShell>
  );
}
