import TextBlock from "./TextBlock";
import { DocHeading, DocSection } from "./QuoteShell";
import {
  AtAGlance,
  ItemDetail,
  Maintenance,
  NeedsFromYou,
  NextSteps,
  RunningCosts,
  ScopeNotes,
} from "./ProposalSections";
import { formatMinor } from "@/utils/quoteMath";
import type { ClientQuote } from "@/types/quote";

export default function QuoteDocument({ quote }: { quote: ClientQuote }) {
  const money = (m: number) => formatMinor(m, quote.currency);
  const sections = [
    ["Overview", quote.overview],
    ["Scope and deliverables", quote.scope],
    ["Timeline", quote.timeline],
  ].filter(([, text]) => text.trim());

  return (
    <>
      <AtAGlance quote={quote} />

      {sections.map(([label, text]) => (
        <DocSection key={label}>
          <DocHeading>{label}</DocHeading>
          <TextBlock text={text} />
        </DocSection>
      ))}

      <DocSection id="included">
        <DocHeading>What&rsquo;s included</DocHeading>
        <table className="qt-items">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="qt-wide">
                Qty
              </th>
              <th scope="col" className="qt-wide">
                Unit price
              </th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {quote.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="block min-w-0 break-words [overflow-wrap:anywhere]">
                    {item.description}
                  </span>
                  <span className="qt-narrow mono">
                    {item.qty} × {money(item.unitMinor)}
                  </span>
                  <ItemDetail detail={item.detail} />
                </td>
                <td className="qt-wide mono">{item.qty}</td>
                <td className="qt-wide mono">{money(item.unitMinor)}</td>
                <td className="mono">{money(item.lineMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="pay-totals qt-totals">
          <div>
            <dt>{quote.discountMinor > 0 ? "Standard value" : "Subtotal"}</dt>
            <dd className="mono">{money(quote.subtotalMinor)}</dd>
          </div>
          {quote.discountMinor > 0 && (
            <div>
              <dt>{quote.discountLabel || "Discount"}</dt>
              <dd className="mono">−{money(quote.discountMinor)}</dd>
            </div>
          )}
          <div className="pay-totals-end">
            <dt>Total</dt>
            <dd className="mono">{money(quote.totalMinor)}</dd>
          </div>
        </dl>
      </DocSection>
    </>
  );
}

export function TermsAndNotes({ quote }: { quote: ClientQuote }) {
  return (
    <>
      <RunningCosts quote={quote} />
      <Maintenance quote={quote} />
      <ScopeNotes quote={quote} />
      <NeedsFromYou quote={quote} />
      <NextSteps quote={quote} />
      {quote.notes.trim() && (
        <DocSection>
          <DocHeading>Notes</DocHeading>
          <TextBlock text={quote.notes} />
        </DocSection>
      )}
      {quote.terms.trim() && (
        <DocSection>
          <DocHeading>Terms</DocHeading>
          <TextBlock text={quote.terms} />
        </DocSection>
      )}
    </>
  );
}
