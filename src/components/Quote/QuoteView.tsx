import type { ReactNode } from "react";
import QuoteDocument, { TermsAndNotes } from "./QuoteDocument";
import JourneyBar from "./JourneyBar";
import { OptionalExtras } from "./ProposalSections";
import StagePlan from "./StagePlan";
import QuoteRail from "./QuoteRail";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { ClientQuote } from "@/types/quote";

/**
 * The quote as the client reads it: title, progress, the summary rail and
 * the numbered document. Shared by the client page and the dashboard's
 * "Preview as client", so the two can't drift apart.
 */
export default function QuoteView({
  quote,
  token,
  query = "",
  admin = false,
  preview = false,
  decision,
}: {
  quote: ClientQuote;
  token: string;
  query?: string;
  /** Opened by Illona, not the client: no accept form, and the rail says so. */
  admin?: boolean;
  /** Dashboard preview: payment buttons are shown but can't be used. */
  preview?: boolean;
  /** The accept and decline form, or what stands in for it. */
  decision?: ReactNode;
}) {
  const firstName = quote.clientName.trim().split(/\s+/)[0];
  const company = quote.clientCompany ? `, ${quote.clientCompany}` : "";
  const paidInFull = quote.status === "accepted" && quote.summary.complete;
  // The day the last payment landed.
  const paidOn = paidInFull
    ? formatDate(
        quote.stages.reduce<string | null>(
          (last, s) => (s.paidAt && (!last || s.paidAt > last) ? s.paidAt : last),
          null,
        ),
      )
    : "";
  return (
    <>
      <div className="pay-intro qt-intro">
        <p className="mono muted pay-kicker">
          Quote {quote.quoteNumber}
          {quote.revision > 1 ? ` · revision ${quote.revision}` : ""}
        </p>
        <h1 className="pay-h1">{quote.title}</h1>
        <p className="pay-lede">
          Prepared for {quote.clientName}
          {company}.
          {quote.status === "sent" &&
            !admin &&
            " Have a read, then accept it at the end when you’re ready."}
        </p>
        {/* Coming back after the last payment: say so first, before anything else. */}
        {paidInFull && (
          <div className="qt-paid">
            <span className="qt-paid-mark" aria-hidden="true">
              ✓
            </span>
            <p className="qt-paid-text">
              <strong>Paid in full{paidOn ? ` on ${paidOn}` : ""}.</strong> Thank you
              {firstName ? `, ${firstName}` : ""}, for working with OceanicCoder.{" "}
              {preview ? (
                <span>Your receipts are under How you pay.</span>
              ) : (
                <a href="#pay">See your receipts</a>
              )}
            </p>
          </div>
        )}
      </div>

      <JourneyBar quote={quote} />

      {/* Always present, so an answer given on this visit is announced. */}
      <p role="status" className="sr-only">
        {quote.status === "accepted"
          ? `Quote accepted. Thank you${firstName ? `, ${firstName}` : ""}.`
          : quote.status === "declined"
            ? "You declined this quote."
            : ""}
      </p>

      <div className="qt-grid">
        <QuoteRail
          quote={quote}
          token={token}
          query={query}
          admin={admin}
          preview={preview}
          labelId="quote-summary"
        />
        <div className="qt-doc">
          <QuoteDocument quote={quote} />
          <StagePlan quote={quote} token={token} query={query} preview={preview} />
          <TermsAndNotes quote={quote} />
          {decision}
          <OptionalExtras quote={quote} money={(m) => formatMinor(m, quote.currency)} />
        </div>
      </div>
    </>
  );
}
