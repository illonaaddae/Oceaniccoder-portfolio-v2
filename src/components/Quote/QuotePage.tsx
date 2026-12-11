import { useParams, useSearchParams } from "react-router-dom";
import QuoteShell, { QuoteError, QuoteLoading } from "./QuoteShell";
import QuoteActions from "./QuoteActions";
import QuoteView from "./QuoteView";
import InactiveLink from "./InactiveLink";
import { LockedQuote } from "./QuoteAccessGate";
import { previewQuery, useClientQuote } from "./useClientQuote";

export default function QuotePage() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  // ?preview=admin is the dashboard's Preview link; ?preview=1 only skips
  // recording the first view.
  const admin = params.get("preview") === "admin";
  const { state, reload, unlocked, setQuote, lock } = useClientQuote(token, {
    preview: params.get("preview") === "1",
    admin,
  });

  if (state.kind === "loading")
    return (
      <QuoteShell title="Your quote">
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
      <QuoteShell title="Your quote">
        <QuoteError message={state.message} onRetry={reload} />
      </QuoteShell>
    );

  const { quote } = state;
  return (
    <QuoteShell title={`${quote.title} · ${quote.quoteNumber}`}>
      <QuoteView
        quote={quote}
        token={token}
        query={previewQuery(admin)}
        admin={admin}
        decision={
          // Only the client answers a quote; the server refuses it from a preview.
          quote.status === "sent" && !admin ? (
            <QuoteActions token={token} quote={quote} onChange={setQuote} onLocked={lock} />
          ) : null
        }
      />
    </QuoteShell>
  );
}
