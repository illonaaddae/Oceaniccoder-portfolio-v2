import { useEffect, useRef, type ComponentRef } from "react";
import { Link } from "react-router-dom";
import { LuMail, LuPrinter } from "react-icons/lu";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { ClientQuote } from "@/types/quote";

/** Same wording as the old next-step card, so emails and help text still match. */
function nextCopy(quote: ClientQuote) {
  const next = quote.stages.find((s) => s.state === "due");
  if (!next) return null;
  // A one-stage quote is paid in full: no deposit, no balance to come.
  const single = quote.stages.length === 1;
  return {
    stage: next,
    lead: single
      ? "Your payment is ready"
      : next.index === 0
        ? "Your deposit is ready to pay"
        : `${next.label} is ready to pay`,
    button: single
      ? "Pay now"
      : next.index === 0
        ? "Pay the deposit"
        : `Pay the ${next.label.toLowerCase()}`,
  };
}

/**
 * The quote's summary on receipt paper (total, dates, payment plan, signature
 * once answered) and the one thing to do next. Sits beside the document from
 * 960px and above it on smaller screens.
 */
export default function QuoteRail({
  quote,
  token,
  query,
  admin,
  preview = false,
  labelId,
}: {
  quote: ClientQuote;
  token: string;
  query: string;
  admin: boolean;
  /** Dashboard preview: the pay button shows but can't be used. */
  preview?: boolean;
  labelId: string;
}) {
  const money = (m: number) => formatMinor(m, quote.currency);
  const goRef = useRef<ComponentRef<"div">>(null);
  const nextRef = useRef<ComponentRef<"a">>(null);
  const seen = useRef(quote.status);

  // Answered on this visit: bring the summary into view (the stamp lands as it
  // arrives), then move focus to the next step. Loading an already-answered
  // quote leaves the page where it is.
  useEffect(() => {
    if (seen.current === quote.status) return;
    seen.current = quote.status;
    if (quote.status !== "accepted" && quote.status !== "declined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    goRef.current?.scrollIntoView?.({ block: "center", behavior: reduce ? "auto" : "smooth" });
    const t = window.setTimeout(
      () => nextRef.current?.focus({ preventScroll: true }),
      reduce ? 0 : 700,
    );
    return () => window.clearTimeout(t);
  }, [quote.status]);

  const { status } = quote;
  const answered = status === "accepted" || status === "declined";
  const next = status === "accepted" ? nextCopy(quote) : null;
  const mail = `mailto:${quote.contact.email}?subject=${encodeURIComponent(`Quote ${quote.quoteNumber}`)}`;
  const count = quote.items.length;
  const paidSome = quote.summary.paidMinor > 0;
  const paidInFull = status === "accepted" && quote.summary.complete;
  // The day the last payment landed.
  const paidOn = paidInFull
    ? formatDate(
        quote.stages.reduce<string | null>(
          (last, s) => (s.paidAt && (!last || s.paidAt > last) ? s.paidAt : last),
          null,
        ),
      )
    : "";
  const firstName = quote.clientName.trim().split(/\s+/)[0];

  return (
    <aside className="qt-rail" aria-labelledby={labelId}>
      {/* Coming back after the last payment: said first, on top of the receipt. */}
      {paidInFull && (
        <div className="qt-paid">
          <span className="qt-paid-mark" aria-hidden="true">
            ✓
          </span>
          <div className="qt-paid-text">
            <p className="qt-paid-title">Paid{paidOn ? ` on ${paidOn}` : ""}</p>
            <p>
              Thank you{firstName ? `, ${firstName}` : ""}, for working with OceanicCoder.{" "}
              {preview ? (
                <span>Receipts are under How you pay.</span>
              ) : (
                <a href="#pay">See your receipts</a>
              )}
            </p>
          </div>
        </div>
      )}
      <div className="pay-bill" data-state={answered ? status : undefined}>
        <div className="pay-feed">
          <div className="pay-paper">
            <h2 id={labelId} className="pay-bill-label">
              Quote total
            </h2>
            <p className="pay-bill-amount">{money(quote.totalMinor)}</p>
            <p className="pay-bill-of">
              {count} {count === 1 ? "item" : "items"} ·{" "}
              {quote.stages.length === 1 ? "one payment" : `paid in ${quote.stages.length} stages`}
            </p>
            <dl className="pay-facts">
              <div>
                <dt>Issued</dt>
                <dd>{formatDate(quote.issuedAt) || "Draft"}</dd>
              </div>
              <div>
                <dt>Valid until</dt>
                <dd>{formatDate(quote.validUntil) || "Not set"}</dd>
              </div>
            </dl>
            <dl className="pay-totals">
              {quote.stages.map((s) => (
                <div key={s.id}>
                  <dt>
                    {s.label} · {s.percent}%
                    {s.state === "paid" && <span className="qt-rail-paid"> · paid</span>}
                  </dt>
                  <dd className="mono">{money(s.amountMinor)}</dd>
                </div>
              ))}
              {paidSome && (
                <div className="pay-totals-end">
                  <dt>{paidInFull ? "Total paid" : "Still to pay"}</dt>
                  <dd className="mono">
                    {money(paidInFull ? quote.summary.paidMinor : quote.summary.balanceMinor)}
                  </dd>
                </div>
              )}
            </dl>
            {/* Answered: signed off at the foot of the receipt, stamped over the signature. */}
            {answered && (
              <div className="qt-signed" data-state={status}>
                <span className="qt-signed-label">
                  {status === "accepted" ? "Accepted by" : "Declined by"}
                </span>
                <span className="qt-signed-name">
                  {status === "accepted"
                    ? quote.acceptedName || quote.clientName
                    : quote.clientName}
                </span>
                {quote.respondedAt && (
                  <span className="qt-signed-date mono">{formatDate(quote.respondedAt)}</span>
                )}
                {/* Two lines, so it's no wider than "Accepted" and clears the name. */}
                <span
                  className="pay-stamp"
                  aria-hidden="true"
                  data-lines={paidInFull ? 2 : undefined}
                >
                  {paidInFull ? (
                    <>
                      Paid
                      <br />
                      in full
                    </>
                  ) : status === "accepted" ? (
                    "Accepted"
                  ) : (
                    "Declined"
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="qt-rail-go" ref={goRef}>
        {(status === "sent" || status === "draft") &&
          (admin ? (
            <p className="qt-rail-next">
              Preview only: your client accepts or declines the quote here.
            </p>
          ) : (
            <a className="rd-btn rd-btn-primary" href="#decision">
              Review and accept
            </a>
          ))}

        {status === "accepted" && quote.summary.complete && (
          <p className="qt-rail-next">Fully paid. Each payment's receipt is under How you pay.</p>
        )}
        {next && !quote.summary.complete && (
          <>
            <p className="qt-rail-next pay-swap">
              {next.lead}: <strong className="mono">{money(next.stage.amountMinor)}</strong>
            </p>
            {preview ? (
              <span
                aria-disabled="true"
                title="Disabled in preview"
                className="rd-btn rd-btn-primary qt-btn-off"
              >
                {next.button}
              </span>
            ) : (
              <Link
                ref={nextRef}
                className="rd-btn rd-btn-primary qt-nudge"
                to={`/q/${token}/pay/${next.stage.id}${query}`}
              >
                {next.button} <span aria-hidden="true">→</span>
              </Link>
            )}
          </>
        )}

        {(status === "declined" || status === "expired") && (
          <>
            <p className="qt-rail-next pay-swap">
              {status === "declined"
                ? "You declined this quote. If that was a mistake, email us and we'll reopen it."
                : "This quote has expired. Ask us for an updated one and we'll send it over."}
            </p>
            <a
              ref={nextRef}
              className="rd-btn rd-btn-secondary"
              href={mail}
              aria-label={`Email us at ${quote.contact.email}`}
            >
              <LuMail aria-hidden="true" /> Email us
            </a>
          </>
        )}

        <button type="button" className="rd-btn rd-btn-secondary" onClick={() => window.print()}>
          <LuPrinter aria-hidden="true" /> Print or save PDF
        </button>
      </div>
    </aside>
  );
}
