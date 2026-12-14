import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { ClientQuote } from "@/types/quote";

/** The day the last payment landed; null while anything is still to pay. */
export function paidInFullOn(quote: ClientQuote): string | null {
  if (quote.status !== "accepted" || !quote.summary.complete) return null;
  const last = quote.stages.reduce<string | null>(
    (latest, s) => (s.paidAt && (!latest || s.paidAt > latest) ? s.paidAt : latest),
    null,
  );
  return last ? formatDate(last) : "";
}

/**
 * A stamp beside the quote's title, with a line under it: "Overdue" while a
 * payment is past its due date, then "Fully paid" with a thank-you once the
 * last payment lands. Nothing otherwise.
 */
export default function QuoteStamp({
  quote,
  preview = false,
}: {
  quote: ClientQuote;
  /** Dashboard preview: nothing to jump to. */
  preview?: boolean;
}) {
  const firstName = quote.clientName.trim().split(/\s+/)[0];
  const paidOn = paidInFullOn(quote);

  if (paidOn !== null) {
    return (
      <div className="qt-paid">
        <p className="qt-paid-stamp">
          <span className="qt-paid-mark" aria-hidden="true">
            ✓
          </span>
          <span className="qt-paid-lines">
            <span className="qt-paid-title">Fully paid</span>
            {paidOn && <span className="qt-paid-date">Last payment {paidOn}</span>}
          </span>
        </p>
        <p className="qt-paid-thanks">
          Thank you{firstName ? `, ${firstName}` : ""}, for working with me.{" "}
          {preview ? (
            <span>Your receipts are below, next to each payment.</span>
          ) : (
            <a href="#pay">See your receipts</a>
          )}
        </p>
      </div>
    );
  }

  const late =
    quote.status === "accepted"
      ? quote.stages.find((s) => s.overdue && s.state !== "paid")
      : undefined;
  if (!late) return null;
  const single = quote.stages.length === 1;
  const what = single ? "payment" : late.label.toLowerCase();
  const dueBy = formatDate(late.dueBy);
  return (
    <div className="qt-paid" data-tone="overdue">
      <p className="qt-paid-stamp">
        <span className="qt-paid-mark" aria-hidden="true">
          !
        </span>
        <span className="qt-paid-lines">
          <span className="qt-paid-title">{single ? "Payment" : late.label} overdue</span>
          {dueBy && <span className="qt-paid-date">Due {dueBy}</span>}
        </span>
      </p>
      <p className="qt-paid-thanks">
        Your {what} of {formatMinor(late.amountMinor, quote.currency)} is past its due date.{" "}
        {preview ? <span>You can pay it below.</span> : <a href="#pay">Pay the {what}</a>}
      </p>
    </div>
  );
}
