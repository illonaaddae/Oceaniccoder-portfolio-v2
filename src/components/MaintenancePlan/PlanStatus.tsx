import { useEffect, useRef, useState } from "react";
import MomoNetworkPicker, { type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import type { ClientPlan, PlanPage } from "@/services/api/maintenancePlan";
import { day, fieldCls, money, primaryBtn, secondaryBtn } from "./planUi";

export interface PayRequest {
  email: string;
  channel?: "card" | "momo";
  network?: string;
}

/**
 * A plan the client already chose: when it starts, paying the first period
 * when it is due, what happens next, and cancelling (with a confirm step).
 */
export default function PlanStatus({
  page,
  plan,
  busy,
  payDisabled,
  preview,
  onPay,
  onCancel,
}: {
  page: PlanPage;
  plan: ClientPlan;
  busy: boolean;
  /** Admin preview or billing paused: no paying. */
  payDisabled: boolean;
  /** Admin preview: no cancelling either (cancelling works while billing is paused). */
  preview: boolean;
  onPay: (req: PayRequest) => void;
  onCancel: () => void;
}) {
  const [email, setEmail] = useState(page.clientEmail);
  const [channel, setChannel] = useState<"card" | "momo">("card");
  const [network, setNetwork] = useState<MomoNetwork | null>(null);
  const [confirming, setConfirming] = useState(false);
  const yesRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  // Opening the confirm moves focus into it; Keep plan brings it back.
  useEffect(() => {
    if (confirming) yesRef.current?.focus();
    else if (wasConfirming.current) cancelRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const amount = money(plan.amountMinor, plan.currency);
  const price = `${plan.name}, ${amount} a ${plan.period}`;
  const cancelled = Boolean(plan.cancelAt);

  const next = () => {
    if (cancelled)
      return `Cancelled. Your plan runs until ${day(plan.cancelAt)}, with no more charges.`;
    if (plan.status === "scheduled" && !page.payable)
      return `Your plan starts on ${day(plan.startsOn)}. I'll email you that day to pay your first ${plan.period}.`;
    if (plan.status === "scheduled") return `Your first ${plan.period} is due now.`;
    return plan.card
      ? `Your card ending ${plan.card.last4} will be charged ${amount} on ${day(plan.paidThrough)}.`
      : `I'll email you an invoice for ${amount} before ${day(plan.paidThrough)}.`;
  };

  const pay = () => {
    if (plan.method === "card") onPay({ email: email.trim() });
    else
      onPay({
        email: email.trim(),
        channel,
        ...(channel === "momo" && network ? { network } : {}),
      });
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-lg font-semibold text-[var(--text-primary)]">{price}</p>
        {plan.status === "active" && plan.paidThrough && (
          <p className="text-[var(--text-secondary)]">Paid until {day(plan.paidThrough)}.</p>
        )}
        <p className="text-[var(--text-secondary)]">{next()}</p>
        {plan.note === "Card can't be charged again" && (
          <p className="text-[var(--text-secondary)]">
            Your bank doesn&apos;t allow repeat charges on that card, so you&apos;ll get an invoice
            before each payment instead.
          </p>
        )}
      </div>

      {page.payable && (
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="pay-email" className="block font-semibold text-[var(--text-primary)]">
              Email for the receipt
            </label>
            <input
              id="pay-email"
              type="email"
              autoComplete="email"
              className={fieldCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {plan.method === "invoice" && (
            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold text-[var(--text-primary)]">Pay with</legend>
              <div className="flex flex-wrap gap-3">
                {(["card", "momo"] as const).map((c) => (
                  <label key={c} className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="channel"
                      className="h-5 w-5 accent-[var(--accent-teal)]"
                      checked={channel === c}
                      onChange={() => setChannel(c)}
                    />
                    <span className="text-[var(--text-primary)]">
                      {c === "card" ? "Card, this time only" : "Mobile Money"}
                    </span>
                  </label>
                ))}
              </div>
              {channel === "momo" && <MomoNetworkPicker value={network} onChange={setNetwork} />}
            </fieldset>
          )}
          <button
            type="button"
            onClick={pay}
            disabled={
              busy || payDisabled || (channel === "momo" && plan.method === "invoice" && !network)
            }
            className={primaryBtn}
            style={{ background: "var(--quote-cta)" }}
          >
            {busy
              ? "Opening the secure window…"
              : plan.method === "card"
                ? `Pay ${amount} now`
                : `Pay ${amount}`}
          </button>
          {plan.method === "card" && (
            <p className="text-sm text-[var(--text-secondary)]">
              Paystack saves your card for the next payments. We never see your full card number.
            </p>
          )}
        </div>
      )}

      {!cancelled && (
        <div className="border-t pt-4 border-[var(--border-subtle)]">
          {confirming ? (
            <div className="space-y-3">
              <p className="font-semibold text-[var(--text-primary)]">
                {plan.periodsPaid > 0
                  ? `Cancel your plan? It keeps running until ${day(plan.paidThrough)}, then stops. Nothing is refunded.`
                  : "Cancel your plan? It ends now."}
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  ref={yesRef}
                  type="button"
                  className={secondaryBtn}
                  disabled={busy || preview}
                  onClick={onCancel}
                >
                  Yes, cancel
                </button>
                <button type="button" className={secondaryBtn} onClick={() => setConfirming(false)}>
                  Keep plan
                </button>
              </div>
            </div>
          ) : (
            <button
              ref={cancelRef}
              type="button"
              className={secondaryBtn}
              disabled={preview}
              onClick={() => setConfirming(true)}
            >
              Cancel plan
            </button>
          )}
        </div>
      )}
    </div>
  );
}
