import { useSearchParams } from "react-router-dom";
import QuoteShell from "@/components/Quote/QuoteShell";
import type { ReceiptView } from "@/types/quote";
import ReceiptDoc from "./ReceiptDoc";

/*
 * Design preview of the receipt, with sample data in the shape
 * /api/quote-receipt returns. ?state=full shows a fully paid quote; the
 * default shows a balance still to pay. Nothing is loaded or saved.
 */

const SAMPLE: ReceiptView = {
  quoteNumber: "Q-2026-0001",
  title: "Online store",
  clientName: "Kofi Mensah",
  clientCompany: "Sample Ltd",
  stageLabel: "Deposit",
  invoiceNumber: "Q-2026-0001-INV-1",
  amountMinor: 450000,
  currency: "GHS",
  method: "Mobile Money (MTN)",
  reference: "Q-2026-0001-INV-1-8KX2QD",
  paidAt: "2026-12-12T10:24:00.000Z",
  balanceMinor: 1050000,
};

export default function ReceiptPreview() {
  const [params] = useSearchParams();
  const full = params.get("state") === "full";
  const receipt: ReceiptView = full
    ? {
        ...SAMPLE,
        stageLabel: "Final payment",
        invoiceNumber: "Q-2026-0001-INV-3",
        reference: "Q-2026-0001-INV-3-2MP9TA",
        method: "Card",
        amountMinor: 450000,
        balanceMinor: 0,
      }
    : SAMPLE;
  return (
    <QuoteShell title={`Receipt ${receipt.reference}`} width="narrow">
      <ReceiptDoc receipt={receipt} />
    </QuoteShell>
  );
}
