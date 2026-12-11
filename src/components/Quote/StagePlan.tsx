import type React from "react";
import { Link } from "react-router-dom";
import { LuCheck } from "react-icons/lu";
import { DocHeading, DocSection } from "./QuoteShell";
import { receiptHref } from "./useClientQuote";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { ClientQuote, ClientStage } from "@/types/quote";

const TAG: Record<ClientStage["state"], string> = { paid: "Paid", due: "Due", later: "Later" };

/** In the admin's preview the stage buttons are shown but can't be clicked. */
function PreviewButton({
  children,
  solid = false,
}: {
  children: React.ReactNode;
  solid?: boolean;
}) {
  return (
    <span
      aria-disabled="true"
      title="Disabled in preview"
      className={`rd-btn ${solid ? "rd-btn-primary" : "rd-btn-secondary"} qt-btn-off`}
    >
      {children}
    </span>
  );
}

function when(s: ClientStage) {
  if (s.state === "paid" && s.paidAt) return `Paid ${formatDate(s.paidAt)}`;
  if (s.state === "due" && s.dueBy) return `Due by ${formatDate(s.dueBy)}`;
  return s.index === 0 ? "Due when you accept" : "Requested when this stage is reached";
}

export default function StagePlan({
  quote,
  token,
  preview = false,
  query = "",
}: {
  quote: ClientQuote;
  token: string;
  /** Admin preview: show the buttons the client would see, but disabled. */
  preview?: boolean;
  /** Added to the pay and invoice links ("?preview=admin" inside the dashboard's Preview). */
  query?: string;
}) {
  const money = (m: number) => formatMinor(m, quote.currency);
  return (
    <DocSection id="pay">
      <DocHeading>How you pay</DocHeading>
      <ol className="qt-stages">
        {quote.stages.map((s) => {
          const canPay = s.state === "due" && quote.status === "accepted";
          const hasButtons = canPay || s.state !== "later" || Boolean(s.receiptPath);
          return (
            <li key={s.id} data-state={s.state}>
              <span className="pay-stage-dot mono">
                {s.state === "paid" ? (
                  <>
                    <LuCheck aria-hidden="true" />
                    <span className="sr-only">Paid</span>
                  </>
                ) : (
                  <span aria-hidden="true">{s.index + 1}</span>
                )}
              </span>
              <div className="qt-stage-text">
                <p className="qt-stage-name">
                  {s.label} <span className="muted">· {s.percent}%</span>
                  <span className="qt-tag mono" data-state={s.state}>
                    {TAG[s.state]}
                  </span>
                </p>
                <p className="qt-stage-when">
                  {when(s)}
                  {s.overdue && <strong className="qt-overdue"> · Overdue</strong>}
                </p>
                {s.note.trim() && <p className="qt-stage-note">{s.note}</p>}
              </div>
              <span className="qt-stage-amt mono">{money(s.amountMinor)}</span>
              {hasButtons && (
                <div className="qt-stage-go">
                  {preview ? (
                    <>
                      {canPay && <PreviewButton solid>Pay now</PreviewButton>}
                      {s.state !== "later" && <PreviewButton>Invoice</PreviewButton>}
                      {s.receiptPath && <PreviewButton>Receipt</PreviewButton>}
                    </>
                  ) : (
                    <>
                      {canPay && (
                        <Link
                          to={`/q/${token}/pay/${s.id}${query}`}
                          className="rd-btn rd-btn-primary"
                        >
                          Pay now
                        </Link>
                      )}
                      {s.state !== "later" && (
                        <Link
                          to={`/q/${token}/invoice/${s.id}${query}`}
                          className="rd-btn rd-btn-secondary"
                        >
                          Invoice
                        </Link>
                      )}
                      {s.receiptPath && (
                        <Link
                          to={receiptHref(s.receiptPath, query)}
                          className="rd-btn rd-btn-secondary"
                        >
                          Receipt
                        </Link>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="qt-small mono">
        Paid {money(quote.summary.paidMinor)} · Balance {money(quote.summary.balanceMinor)}
      </p>
    </DocSection>
  );
}
