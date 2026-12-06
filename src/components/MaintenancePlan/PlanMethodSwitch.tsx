import { useEffect, useRef, useState } from "react";
import type { ClientPlan, PlanMethod } from "@/services/api/maintenancePlan";
import { radioCls, secondaryBtn } from "./planUi";

const CONSENT_NEEDED = "Tick the box to agree to automatic charges.";

/**
 * Switches an open plan between invoices and automatic card payments, after
 * a confirm. Switching to card needs the consent box ticked again (the
 * server records it); switching to invoices removes the saved card.
 */
export default function PlanMethodSwitch({
  plan,
  consentText,
  busy,
  disabled,
  cardDisabled,
  onSwitch,
}: {
  plan: ClientPlan;
  /** The box's words, from the server: what the client agrees to. */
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
  // Opening moves focus into the confirm; "Keep as it is" brings it back.
  useEffect(() => {
    if (open) (toCard ? boxRef : yesRef).current?.focus();
    else if (wasOpen.current) openRef.current?.focus();
    wasOpen.current = open;
  }, [open, toCard]);

  if (toCard && !consentText) return null;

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
        className={secondaryBtn}
        disabled={disabled || (toCard && cardDisabled)}
        onClick={() => setOpen(true)}
      >
        {toCard ? "Pay by card automatically" : "Pay by invoice instead"}
      </button>
    );

  return (
    <div className="space-y-3">
      <p className="font-semibold text-[var(--text-primary)]">
        {toCard
          ? "Switch to automatic card payments? Your next payment is made by card on this page, which saves the card."
          : "Switch to invoices? Your saved card is removed, and you'll get an invoice by email before each payment."}
      </p>
      {toCard && (
        <div className="space-y-2">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              ref={boxRef}
              type="checkbox"
              className={radioCls}
              checked={consent}
              aria-invalid={consentError || undefined}
              aria-describedby={consentError ? "switch-consent-error" : undefined}
              onChange={(e) => {
                setConsent(e.target.checked);
                if (e.target.checked) setConsentError(false);
              }}
            />
            <span className="text-[var(--text-primary)]">{consentText}</span>
          </label>
          {consentError && (
            <p
              id="switch-consent-error"
              role="alert"
              className="pl-8 text-sm font-semibold text-[var(--status-failed-text)]"
            >
              {CONSENT_NEEDED}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          ref={yesRef}
          type="button"
          className={secondaryBtn}
          disabled={busy || disabled}
          onClick={confirm}
        >
          {toCard ? "Switch to card" : "Yes, switch to invoices"}
        </button>
        <button type="button" className={secondaryBtn} onClick={() => setOpen(false)}>
          Keep as it is
        </button>
      </div>
    </div>
  );
}
