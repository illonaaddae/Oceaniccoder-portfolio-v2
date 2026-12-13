import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { LuCircleAlert, LuCreditCard, LuFileText } from "react-icons/lu";
import type { PlanChoice, PlanMethod, PlanPage, PlanPeriod } from "@/services/api/maintenancePlan";
import { day, money } from "@/components/MaintenancePlan/planUi";
import PlanSlip from "./PlanSlip";

const CONSENT_NEEDED = "Tick the box to agree to automatic charges.";

/**
 * Choosing a plan: the slip on the left follows the choice; on the right the
 * plan, how often and how to pay as the pay page's tiles. Same rules as the
 * live chooser: the card box starts unticked, its words come from the server,
 * and changing the plan or period clears it.
 */
export default function PlanChoose({
  page,
  busy,
  disabled,
  onChoose,
  footer,
}: {
  page: PlanPage;
  busy: boolean;
  /** Admin preview: shown, never sent. */
  disabled: boolean;
  onChoose: (choice: PlanChoice) => void;
  /** The page's error line, kept at the end of the form. */
  footer?: React.ReactNode;
}) {
  const id = useId();
  const first = page.plans[0];
  const [planId, setPlanId] = useState(first ? first.id : "");
  const [period, setPeriod] = useState<PlanPeriod>(first && first.monthlyMinor ? "month" : "year");
  const [method, setMethod] = useState<PlanMethod>("card");
  const [email, setEmail] = useState(page.clientEmail);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const boxRef = useRef<HTMLInputElement>(null);

  const plan = page.plans.find((p) => p.id === planId) || first;
  if (!plan) return null;
  const texts = page.consentTexts[plan.id] || { month: null, year: null };
  const consentText = texts[period] || "";
  const amountMinor = (period === "month" ? plan.monthlyMinor : plan.yearlyMinor) || 0;

  const pickPlan = (next: string) => {
    const p = page.plans.find((x) => x.id === next);
    setPlanId(next);
    setConsent(false);
    if (p && period === "year" && !p.yearlyMinor) setPeriod("month");
    if (p && period === "month" && !p.monthlyMinor) setPeriod("year");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // aria-disabled, not disabled (it may hold focus): presses stop here.
    if (busy || disabled) return;
    if (method === "card" && !consent) {
      setConsentError(true);
      boxRef.current?.focus();
      return;
    }
    onChoose({ planId: plan.id, period, method, email: email.trim(), consent });
  };

  const periods = (
    [
      ["month", plan.monthlyMinor, "Monthly"],
      ["year", plan.yearlyMinor, "Yearly"],
    ] as const
  ).filter(([, minor]) => Boolean(minor));

  return (
    <div className="pay-grid">
      <PlanSlip
        label="Your plan"
        amount={money(amountMinor, page.currency)}
        of={`${plan.name}, every ${period}`}
        facts={[
          ["How you pay", method === "card" ? "Card, charged automatically" : "Invoice each time"],
          ["Starts", day(page.startsOn)],
        ]}
      />

      <section className="pay-panel" aria-label="Choose your plan">
        <form onSubmit={submit} noValidate>
          <fieldset>
            <legend className="pay-sub">Plan</legend>
            <div className="bf-tiles pay-tiles pl-tiles">
              {page.plans.map((p) => (
                <label key={p.id} className="bf-tile pay-tile pl-tile">
                  <input
                    type="radio"
                    name={`${id}-plan`}
                    checked={p.id === plan.id}
                    onChange={() => pickPlan(p.id)}
                  />
                  <span>{p.name}</span>
                  <span className="bf-tile-sub">
                    {p.monthlyMinor
                      ? `${money(p.monthlyMinor, page.currency)} a month`
                      : `${money(p.yearlyMinor || 0, page.currency)} a year`}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="pay-sub">How often</legend>
            <div className="bf-tiles pay-tiles pl-tiles">
              {periods.map(([p, minor, label]) => (
                <label key={p} className="bf-tile pay-tile pl-tile">
                  <input
                    type="radio"
                    name={`${id}-period`}
                    checked={period === p}
                    onChange={() => {
                      setPeriod(p);
                      setConsent(false);
                    }}
                  />
                  <span>{label}</span>
                  <span className="bf-tile-sub">{money(minor || 0, page.currency)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="pay-sub">How to pay</legend>
            <div className="bf-tiles pay-tiles pl-tiles pl-tiles-wide">
              <label className="bf-tile pay-tile">
                <input
                  type="radio"
                  name={`${id}-method`}
                  checked={method === "card"}
                  onChange={() => setMethod("card")}
                />
                <LuCreditCard className="bf-tile-icon" aria-hidden="true" />
                <span>Card, charged automatically</span>
                <span className="bf-tile-sub">
                  Your card is saved by Paystack and charged each {period}.
                </span>
              </label>
              <label className="bf-tile pay-tile">
                <input
                  type="radio"
                  name={`${id}-method`}
                  checked={method === "invoice"}
                  onChange={() => {
                    setMethod("invoice");
                    setConsentError(false);
                  }}
                />
                <LuFileText className="bf-tile-icon" aria-hidden="true" />
                <span>Invoice, pay each time</span>
                <span className="bf-tile-sub">
                  An invoice by email before each payment: Mobile Money, card or bank transfer.
                </span>
              </label>
            </div>
          </fieldset>

          <div className="hl-field pl-field">
            <label htmlFor={`${id}-email`} className="hl-label">
              Email for receipts
            </label>
            <input
              id={`${id}-email`}
              className="hl-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {method === "card" && (
            <div className="pl-consent">
              <label className="bf-consent">
                <input
                  ref={boxRef}
                  type="checkbox"
                  checked={consent}
                  aria-invalid={consentError || undefined}
                  aria-describedby={consentError ? `${id}-consent-error` : undefined}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    if (e.target.checked) setConsentError(false);
                  }}
                />
                <span>{consentText}</span>
              </label>
              <p className="pay-hint pl-consent-hint">
                You can cancel at any time.{" "}
                <Link to="/maintenance-terms" className="pl-terms">
                  Plan terms
                </Link>
              </p>
              {consentError && (
                <p id={`${id}-consent-error`} role="alert" className="hl-field-error">
                  <LuCircleAlert aria-hidden="true" />
                  <span>{CONSENT_NEEDED}</span>
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            aria-disabled={busy || disabled || undefined}
            className="rd-btn rd-btn-primary pay-btn pl-go"
            aria-busy={busy || undefined}
          >
            {busy ? (
              <>
                <span className="pay-spin" aria-hidden="true" />
                Starting your plan&hellip;
              </>
            ) : (
              "Start plan"
            )}
          </button>
          {footer}
        </form>
      </section>
    </div>
  );
}
