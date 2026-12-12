import { useId } from "react";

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
}: {
  label: string;
  amount: string;
  of: string;
  facts: Array<[string, string]>;
  stamp?: { text: string; status: SlipStatus };
}) {
  const id = useId();
  return (
    <aside
      className="pay-bill rc-bill pl-bill"
      aria-labelledby={`${id}-label`}
      data-status={stamp?.status}
    >
      <div className="pay-paper rc-paper">
        <div className="rc-head">
          <span className="rc-mark">oceaniccoder</span>
          <span className="rc-kind mono">Maintenance</span>
        </div>
        {stamp && (
          <span className="pay-stamp" aria-hidden="true">
            {stamp.text}
          </span>
        )}
        <h2 id={`${id}-label`} className="pay-bill-label">
          {label}
        </h2>
        <p className="pay-bill-amount">{amount}</p>
        <p className="pay-bill-of">{of}</p>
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
    </aside>
  );
}
