import { useId } from "react";
import { LuPrinter } from "react-icons/lu";
import type { ReceiptView } from "@/types/quote";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import "./receipt.css";

/**
 * The receipt (/receipt/<ref>) in the new design: the same paper slip the paid
 * page prints (torn edge, dashed rules, the Paid stamp), standing still as a
 * document to keep. Same facts as the live receipt, nothing added.
 */
export default function ReceiptDoc({ receipt }: { receipt: ReceiptView }) {
  const id = useId();
  const money = (m: number) => formatMinor(m, receipt.currency);
  const from = `${receipt.clientName}${receipt.clientCompany ? `, ${receipt.clientCompany}` : ""}`;
  const facts: [string, string, boolean?][] = [
    ["Received from", from],
    ["Paid by", receipt.method],
    ["Quote", `${receipt.quoteNumber} · ${receipt.title}`],
    ["Stage", receipt.stageLabel],
    ["Invoice", receipt.invoiceNumber, true],
    ["Reference", receipt.reference, true],
  ];

  return (
    <div className="rc">
      <div className="pay-intro">
        <p className="mono muted pay-kicker">Receipt · {receipt.reference}</p>
        <h1 className="pay-h1">Receipt</h1>
        <p className="pay-lede">
          {money(receipt.amountMinor)} received on {formatDate(receipt.paidAt)}. Keep this for your
          records.
        </p>
      </div>

      <article className="pay-bill rc-bill" aria-labelledby={`${id}-paid`}>
        <div className="pay-paper rc-paper">
          <header className="rc-head">
            <span className="rc-mark">oceaniccoder</span>
            <span className="rc-kind mono">Receipt</span>
          </header>

          <span className="pay-stamp" aria-hidden="true">
            Paid
          </span>
          <h2 id={`${id}-paid`} className="pay-bill-label">
            Amount paid
          </h2>
          <p className="pay-bill-amount">{money(receipt.amountMinor)}</p>
          <p className="pay-bill-of">{formatDate(receipt.paidAt)}</p>

          <dl className="pay-facts">
            {facts.map(([label, value, mono]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={mono ? "mono" : undefined}>{value}</dd>
              </div>
            ))}
          </dl>

          <dl className="pay-totals">
            <div className="pay-totals-end">
              <dt>Balance remaining</dt>
              <dd className="mono">
                {receipt.balanceMinor > 0 ? money(receipt.balanceMinor) : "Fully paid"}
              </dd>
            </div>
          </dl>

          {/* A div, not <footer>: the live site tints every light-mode footer
              grey with !important (styles/components.css). */}
          <div className="rc-foot">
            <span>OceanicCoder · Web and app development</span>
            <span>hello@oceaniccoder.dev · oceaniccoder.dev</span>
          </div>
        </div>
      </article>

      <div className="rc-actions">
        <button type="button" className="rd-btn rd-btn-secondary" onClick={() => window.print()}>
          <LuPrinter aria-hidden="true" /> Print or save PDF
        </button>
      </div>
    </div>
  );
}
