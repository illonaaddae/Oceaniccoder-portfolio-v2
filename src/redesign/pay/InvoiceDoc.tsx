import { useId } from "react";
import { Link } from "react-router-dom";
import { LuArrowLeft, LuArrowRight, LuPrinter } from "react-icons/lu";
import type { ClientQuote, ClientStage } from "@/types/quote";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import "./receipt.css";

interface Props {
  quote: Pick<ClientQuote, "clientName" | "clientCompany" | "title" | "quoteNumber" | "currency">;
  stage: Pick<
    ClientStage,
    | "label"
    | "percent"
    | "amountMinor"
    | "state"
    | "overdue"
    | "invoiceNumber"
    | "dueAt"
    | "dueBy"
    | "paidAt"
  >;
  /** The stage's pay page, when it can be paid now. */
  payTo?: string;
  /** The receipt, once it is paid. */
  receiptTo?: string;
  /** The quote this invoice belongs to. */
  backTo: string;
}

/**
 * A stage invoice (/q/<token>/invoice/<stage>) in the new design: the
 * receipt's paper slip, stamped Due, Overdue or Paid. Same facts and links as
 * the live invoice, nothing added.
 */
export default function InvoiceDoc({ quote, stage, payTo, receiptTo, backTo }: Props) {
  const id = useId();
  const money = (m: number) => formatMinor(m, quote.currency);
  const paid = stage.state === "paid";
  const status = paid ? "paid" : stage.overdue ? "overdue" : "due";
  const billedTo = `${quote.clientName}${quote.clientCompany ? `, ${quote.clientCompany}` : ""}`;
  const amount = money(stage.amountMinor);
  const lede = paid
    ? `${amount} paid${stage.paidAt ? ` on ${formatDate(stage.paidAt)}` : ""}. Thank you.`
    : stage.overdue
      ? `${amount} was due by ${formatDate(stage.dueBy)}.`
      : `${amount} due by ${formatDate(stage.dueBy)}.`;
  const facts: [string, string][] = [
    ["Billed to", billedTo],
    ["From", "OceanicCoder · hello@oceaniccoder.dev"],
    ["Issued", formatDate(stage.dueAt)],
    ["Due by", formatDate(stage.dueBy)],
  ];

  return (
    <div className="rc">
      <div className="pay-intro">
        <p className="mono muted pay-kicker">Invoice · {stage.invoiceNumber}</p>
        <h1 className="pay-h1">Invoice</h1>
        <p className="pay-lede">{lede}</p>
      </div>

      <article className="pay-bill rc-bill" data-status={status} aria-labelledby={`${id}-amount`}>
        <div className="pay-paper rc-paper">
          <header className="rc-head">
            <span className="rc-mark">oceaniccoder</span>
            <span className="rc-kind mono">Invoice</span>
          </header>

          <span className="pay-stamp" aria-hidden="true">
            {status}
          </span>
          <h2 id={`${id}-amount`} className="pay-bill-label">
            {paid ? "Amount paid" : "Amount due"}
          </h2>
          <p className="pay-bill-amount">{amount}</p>
          <p className="pay-bill-of">
            {paid ? "Paid" : stage.overdue ? "Overdue · was due by" : "Due by"}{" "}
            {formatDate(paid ? stage.paidAt : stage.dueBy)}
          </p>

          <dl className="pay-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <dl className="pay-totals">
            <div className="iv-line">
              <dt>
                {stage.label} ({stage.percent}%) for {quote.title}
                <span className="iv-line-of">Quote {quote.quoteNumber}</span>
              </dt>
              <dd className="mono">{amount}</dd>
            </div>
            <div className="pay-totals-end">
              <dt>{paid ? "Amount paid" : "Amount due"}</dt>
              <dd className="mono">{amount}</dd>
            </div>
          </dl>

          <div className="rc-foot">
            <span>OceanicCoder · Web and app development</span>
            <span>hello@oceaniccoder.dev · oceaniccoder.dev</span>
          </div>
        </div>
      </article>

      <div className="rc-actions iv-actions">
        {payTo && (
          <Link to={payTo} className="rd-btn rd-btn-primary">
            Pay now <LuArrowRight aria-hidden="true" />
          </Link>
        )}
        {receiptTo && (
          <Link to={receiptTo} className="rd-btn rd-btn-secondary">
            Receipt
          </Link>
        )}
        <button type="button" className="rd-btn rd-btn-secondary" onClick={() => window.print()}>
          <LuPrinter aria-hidden="true" /> Print or save PDF
        </button>
      </div>
      <p className="iv-back">
        <Link to={backTo} className="link">
          <LuArrowLeft aria-hidden="true" /> Back to quote
        </Link>
      </p>
    </div>
  );
}
