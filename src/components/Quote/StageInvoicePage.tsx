import { Navigate, useParams, useSearchParams } from "react-router-dom";
import QuoteShell, { QuoteError, QuoteLoading } from "./QuoteShell";
import InactiveLink from "./InactiveLink";
import { LockedQuote } from "./QuoteAccessGate";
import { previewQuery, receiptHref, useClientQuote } from "./useClientQuote";
import InvoiceDoc from "@/redesign/pay/InvoiceDoc";

export default function StageInvoicePage() {
  const { token = "", stageId = "" } = useParams();
  const [params] = useSearchParams();
  const admin = params.get("preview") === "admin";
  const query = previewQuery(admin);
  const { state, reload, unlocked } = useClientQuote(token, { preview: true, admin });
  if (state.kind === "loading")
    return (
      <QuoteShell title="Invoice" width="narrow">
        <QuoteLoading />
      </QuoteShell>
    );
  if (state.kind === "inactive")
    return (
      <QuoteShell title="Link not active" width="narrow">
        <InactiveLink />
      </QuoteShell>
    );
  if (state.kind === "locked")
    return (
      <LockedQuote
        token={token}
        onUnlocked={unlocked}
        onRetry={reload}
        admin={admin}
        cookieBlocked={state.cookieBlocked}
      />
    );
  if (state.kind === "error")
    return (
      <QuoteShell title="Invoice" width="narrow">
        <QuoteError message={state.message} onRetry={reload} />
      </QuoteShell>
    );

  const { quote } = state;
  const stage = quote.stages.find((s) => s.id === stageId);
  if (!stage || stage.state === "later") return <Navigate to={`/q/${token}${query}`} replace />;

  // The receipt's paper slip, stamped Due, Overdue or Paid (approved 2026-12-12).
  return (
    <QuoteShell title={`Invoice ${stage.invoiceNumber}`} width="narrow">
      <InvoiceDoc
        quote={quote}
        stage={stage}
        payTo={stage.state === "due" ? `/q/${token}/pay/${stage.id}${query}` : undefined}
        receiptTo={stage.receiptPath ? receiptHref(stage.receiptPath, query) : undefined}
        backTo={`/q/${token}${query}`}
      />
    </QuoteShell>
  );
}
