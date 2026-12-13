import { useSearchParams } from "react-router-dom";
import QuoteShell from "@/components/Quote/QuoteShell";
import InvoiceDoc from "./InvoiceDoc";

/*
 * Design preview of a stage invoice, with sample data in the shape
 * useClientQuote returns. ?state=overdue and ?state=paid show the other two
 * states; the default is due. Nothing is loaded or saved, and the links stay
 * inside the preview.
 */

const QUOTE = {
  clientName: "Kofi Mensah",
  clientCompany: "Sample Ltd",
  title: "Online store",
  quoteNumber: "Q-2026-0001",
  currency: "GHS" as const,
};

const DUE = {
  label: "Design sign-off",
  percent: 30,
  amountMinor: 450000,
  state: "due" as const,
  overdue: false,
  invoiceNumber: "Q-2026-0001-INV-2",
  dueAt: "2026-12-12T10:00:00.000Z",
  dueBy: "2026-12-19T10:00:00.000Z",
  paidAt: null,
};

export default function InvoicePreview() {
  const [params] = useSearchParams();
  const state = params.get("state");
  const stage =
    state === "paid"
      ? { ...DUE, state: "paid" as const, paidAt: "2026-12-15T09:12:00.000Z" }
      : state === "overdue"
        ? {
            ...DUE,
            overdue: true,
            dueAt: "2026-11-28T10:00:00.000Z",
            dueBy: "2026-12-05T10:00:00.000Z",
          }
        : DUE;
  return (
    <QuoteShell title={`Invoice ${stage.invoiceNumber}`} width="narrow">
      <InvoiceDoc
        quote={QUOTE}
        stage={stage}
        payTo={stage.state === "due" ? "/new/pay-preview" : undefined}
        receiptTo={stage.state === "paid" ? "/new/receipt-preview" : undefined}
        backTo="/new/quote-preview"
      />
    </QuoteShell>
  );
}
