import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuCircleAlert } from "react-icons/lu";
import type { ClientPlan, PlanMethod } from "@/services/api/maintenancePlan";

const CONSENT_NEEDED = "Tick the box to agree to automatic charges.";

/**
 * Switches an open plan between invoices and automatic card payments, after
 * a confirm. Switching to card needs
 * the box ticked again (the server records it); switching to invoices removes
 * the saved card.
 */
export default function PlanSwitch({
  plan,
  consentText,
  busy,
  disabled,
  cardDisabled,
  onSwitch,
}: {
  plan: ClientPlan;
  consentText: string | null;
  busy: boolean;
  /** Admin preview: shown, never sent. */
  disabled: boolean;
  /** Billing paused: switching to card waits; switching to invoices still works. */
  cardDisabled: boolean;
  onSwitch: (method: PlanMethod, consent?: boolean) => void;
}) {
  const toCard = plan.method === "invoice";
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLInputElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const id = useId();
  useEffect(() => {
    if (open) (toCard ? boxRef : yesRef).current?.focus();
    else if (wasOpen.current) openRef.current?.focus();
    wasOpen.current = open;
  }, [open, toCard]);

  if (toCard && !consentText) return null;

  const close = () => {
    setOpen(false);
    setConsent(false);
    setConsentError(false);
  };

  const confirm = () => {
    if (!toCard) return onSwitch("invoice");
    if (!consent) {
      setConsentError(true);
      boxRef.current?.focus();
      return;
    }
    onSwitch("card", true);
  };

  if (!open)
    return (
      <button
        ref={openRef}
        type="button"
        className="rd-btn rd-btn-secondary"
        disabled={disabled || (toCard && cardDisabled)}
        onClick={() => setOpen(true)}
      >
        {toCard ? "Pay by card automatically" : "Pay by invoice instead"}
      </button>
    );

  return (
    <div role="group" aria-labelledby={`${id}-q`} className="pl-confirm">
      <p id={`${id}-q`} className="pl-confirm-q">
        {toCard
          ? "Switch to automatic card payments? You pay the next one by card on this page, through Paystack. Paystack then keeps the card and charges it automatically each time."
          : "Switch to invoices? Your card won't be charged again, and you'll get an invoice by email before each payment."}
      </p>
      {toCard && (
        <div className="pl-consent">
          <label className="bf-consent">
            <input
              ref={boxRef}
              type="checkbox"
              checked={consent}
              aria-invalid={consentError || undefined}
              aria-describedby={consentError ? `${id}-err` : undefined}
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
            <p id={`${id}-err`} role="alert" className="hl-field-error">
              <LuCircleAlert aria-hidden="true" />
              <span>{CONSENT_NEEDED}</span>
            </p>
          )}
        </div>
      )}
      <div className="pl-actions">
        <button
          ref={yesRef}
          type="button"
          className="rd-btn rd-btn-primary"
          disabled={busy || disabled}
          onClick={confirm}
        >
          {toCard ? "Switch to card" : "Yes, switch to invoices"}
        </button>
        <button type="button" className="rd-btn rd-btn-secondary" disabled={busy} onClick={close}>
          Keep as it is
        </button>
      </div>
    </div>
  );
}
