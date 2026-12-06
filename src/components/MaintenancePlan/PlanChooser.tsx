import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { PlanChoice, PlanMethod, PlanPage, PlanPeriod } from "@/services/api/maintenancePlan";
import { choiceCls, day, fieldCls, money, primaryBtn, radioCls } from "./planUi";

const CONSENT_NEEDED = "Tick the box to agree to automatic charges.";

/**
 * The plan, how often and how to pay. The card consent box is unticked and
 * its words come from the server, which stores exactly what was agreed to.
 */
export default function PlanChooser({
  page,
  busy,
  disabled,
  onChoose,
}: {
  page: PlanPage;
  busy: boolean;
  /** Admin preview: shown, never sent. */
  disabled: boolean;
  onChoose: (choice: PlanChoice) => void;
}) {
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

  const pickPlan = (id: string) => {
    const next = page.plans.find((p) => p.id === id);
    setPlanId(id);
    setConsent(false);
    if (next && period === "year" && !next.yearlyMinor) setPeriod("month");
    if (next && period === "month" && !next.monthlyMinor) setPeriod("year");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (method === "card" && !consent) {
      setConsentError(true);
      boxRef.current?.focus();
      return;
    }
    onChoose({ planId: plan.id, period, method, email: email.trim(), consent });
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold text-[var(--text-primary)]">Plan</legend>
        {page.plans.map((p) => (
          <label key={p.id} className={choiceCls}>
            <input
              type="radio"
              name="plan"
              className={radioCls}
              checked={p.id === plan.id}
              onChange={() => pickPlan(p.id)}
            />
            <span className="font-semibold text-[var(--text-primary)]">
              {p.name}
              <span className="block text-sm font-normal text-[var(--text-secondary)]">
                {p.monthlyMinor
                  ? `${money(p.monthlyMinor, page.currency)} a month`
                  : `${money(p.yearlyMinor || 0, page.currency)} a year`}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold text-[var(--text-primary)]">How often</legend>
        {plan.monthlyMinor ? (
          <label className={choiceCls}>
            <input
              type="radio"
              name="period"
              className={radioCls}
              checked={period === "month"}
              onChange={() => {
                setPeriod("month");
                setConsent(false);
              }}
            />
            <span className="text-[var(--text-primary)]">
              Monthly, {money(plan.monthlyMinor, page.currency)}
            </span>
          </label>
        ) : null}
        {plan.yearlyMinor ? (
          <label className={choiceCls}>
            <input
              type="radio"
              name="period"
              className={radioCls}
              checked={period === "year"}
              onChange={() => {
                setPeriod("year");
                setConsent(false);
              }}
            />
            <span className="text-[var(--text-primary)]">
              Yearly, {money(plan.yearlyMinor, page.currency)}
            </span>
          </label>
        ) : null}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold text-[var(--text-primary)]">How to pay</legend>
        <label className={choiceCls}>
          <input
            type="radio"
            name="method"
            className={radioCls}
            checked={method === "card"}
            onChange={() => setMethod("card")}
          />
          <span className="font-semibold text-[var(--text-primary)]">
            Card, charged automatically
            <span className="block text-sm font-normal text-[var(--text-secondary)]">
              Your card is saved by Paystack and charged each {period}.
            </span>
          </span>
        </label>
        <label className={choiceCls}>
          <input
            type="radio"
            name="method"
            className={radioCls}
            checked={method === "invoice"}
            onChange={() => {
              setMethod("invoice");
              setConsentError(false);
            }}
          />
          <span className="font-semibold text-[var(--text-primary)]">
            Invoice, pay each time
            <span className="block text-sm font-normal text-[var(--text-secondary)]">
              An invoice by email before each payment: Mobile Money, card or bank transfer.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="plan-email" className="block font-semibold text-[var(--text-primary)]">
          Email for receipts
        </label>
        <input
          id="plan-email"
          type="email"
          autoComplete="email"
          className={fieldCls}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      {method === "card" && (
        <div className="space-y-2">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              ref={boxRef}
              type="checkbox"
              className={radioCls}
              checked={consent}
              aria-invalid={consentError || undefined}
              aria-describedby={consentError ? "plan-consent-error" : undefined}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (e.target.checked) setConsentError(false);
              }}
            />
            <span className="text-[var(--text-primary)]">{consentText}</span>
          </label>
          <p className="pl-8 text-sm text-[var(--text-secondary)]">
            You can cancel at any time.{" "}
            <Link
              to="/maintenance-terms"
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2 text-[var(--accent-teal)] hover:no-underline"
            >
              Plan terms
            </Link>
          </p>
          {consentError && (
            <p
              id="plan-consent-error"
              role="alert"
              className="pl-8 text-sm font-semibold text-[var(--status-failed-text)]"
            >
              {CONSENT_NEEDED}
            </p>
          )}
        </div>
      )}

      <p className="text-[var(--text-secondary)]">Your plan starts on {day(page.startsOn)}.</p>
      <button
        type="submit"
        disabled={busy || disabled}
        className={primaryBtn}
        style={{ background: "var(--quote-cta)" }}
      >
        {busy ? "Starting your plan…" : "Start plan"}
      </button>
    </form>
  );
}
