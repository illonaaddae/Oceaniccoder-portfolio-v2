import { useId, type ReactNode } from "react";
import { LuScissors } from "react-icons/lu";
import type { Mood } from "./PlanBuddy";

export type SlipStatus = "active" | "due" | "overdue" | "quiet";

/**
 * The plan as the receipt's paper slip: the amount, what it is for, a few
 * facts and, once chosen, a stamp saying where it stands.
 */
export default function PlanSlip({
  label,
  amount,
  of,
  facts,
  stamp,
  printed = false,
  mood = "idle",
  scissors = false,
  children,
}: {
  label: string;
  amount: string;
  of: string;
  facts: Array<[string, string]>;
  stamp?: { text: string; status: SlipStatus };
  /** A payment just went through: the slip prints out like the pay page's receipt. */
  printed?: boolean;
  /** The cancel moment: the slip flinches, is relieved or says goodbye. */
  mood?: Mood;
  /** Style A: scissors come to the dashed line while Cancel is open. */
  scissors?: boolean;
  /** Under the slip, travelling with it (style B's bot). */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <aside
      className="pay-bill rc-bill pl-bill"
      aria-labelledby={`${id}-label`}
      data-status={stamp?.status}
      data-state={printed ? "paid" : undefined}
      data-mood={scissors ? mood : undefined}
    >
      {/* Paid: the pay page's till printer feeds the slip out, then the stamp
          lands (pay.css). Decoration only. */}
      {printed && (
        <div className="pay-printer" aria-hidden="true">
          <div className="pay-printer-body">
            <span className="pay-printer-seam" />
            <span className="pay-printer-mark">oceaniccoder</span>
            <span className="pay-printer-led" />
            <span className="pay-printer-key" />
          </div>
        </div>
      )}
      <div className="pay-feed">
        <div className="pay-paper rc-paper">
          <div className="rc-head">
            <span className="rc-mark">oceaniccoder</span>
            <span className="rc-kind mono">Maintenance</span>
          </div>
          {stamp && (
            <span key={stamp.text} className="pay-stamp" aria-hidden="true">
              {stamp.text}
            </span>
          )}
          <h2 id={`${id}-label`} className="pay-bill-label">
            {label}
          </h2>
          <p className="pay-bill-amount">{amount}</p>
          <p className="pay-bill-of">{of}</p>
          {scissors && mood !== "idle" && (
            <div className="pl-snip" aria-hidden="true">
              <LuScissors />
            </div>
          )}
          <dl className="pay-facts">
            {stamp && (
              <div className="sr-only">
                <dt>Status</dt>
                <dd>{stamp.text}</dd>
              </div>
            )}
            {facts.map(([dt, dd]) => (
              <div key={dt}>
                <dt>{dt}</dt>
                <dd>{dd}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {children}
    </aside>
  );
}
