import { useEffect, useRef, useState } from "react";
import MomoNetworkPicker, { type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import type { ClientPlan, PlanMethod, PlanPage } from "@/services/api/maintenancePlan";
import PlanMethodSwitch from "./PlanMethodSwitch";
import { day, fieldCls, money, primaryBtn, secondaryBtn } from "./planUi";

export interface PayRequest {
  email: string;
  channel?: "card" | "momo";
  network?: string;
}

/**
 * A plan the client already chose: when it starts, paying a period when it
 * is due (the first, an invoice or a missed one), what happens next,
 * switching card or invoice, and cancelling (each with a confirm step).
 */
export default function PlanStatus({
  page,
  plan,
  busy,
  payDisabled,
  preview,
  paused,
  onPay,
  onCancel,
  onSwitch,
}: {
  page: PlanPage;
  plan: ClientPlan;
  busy: boolean;
  /** Admin preview or billing paused: no paying. */
  payDisabled: boolean;
  /** Admin preview: no cancelling either (cancelling works while billing is paused). */
  preview: boolean;
  /** Billing paused: no switching to card. */
  paused: boolean;
  onPay: (req: PayRequest) => void;
  onCancel: () => void;
  onSwitch: (method: PlanMethod, consent?: boolean) => void;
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

  // A card plan with no card saved yet pays by card, which saves it.
  const cardOnly = plan.method === "card" && !page.savedCard;
  const overdue = plan.status === "overdue";

  const next = () => {
    if (cancelled)
      return `Cancelled. Your plan runs until ${day(plan.cancelAt)}, with no more charges.`;
    if (plan.status === "scheduled" && !page.payable)
      return `Your plan starts on ${day(plan.startsOn)}. I'll email you that day to pay your first ${plan.period}.`;
    if (plan.status === "scheduled") return `Your first ${plan.period} is due now.`;
    if (page.chargePending)
      return plan.card
        ? `Your card ending ${plan.card.last4} is being charged ${amount}. This can take up to a day.`
        : `Your card is being charged ${amount}. This can take up to a day.`;
    if (overdue)
      return `Your payment of ${amount} is overdue. Pay by ${day(page.stopsOn)} to keep your plan.`;
    if (page.savedCard && plan.card)
      return `Your card ending ${plan.card.last4} will be charged ${amount} on ${day(plan.paidThrough)}.`;
    if (page.payable) return `Your next ${plan.period} is due on ${day(page.dueOn)}.`;
    return plan.method === "card"
      ? `I'll email you a link to pay by card before ${day(plan.paidThrough)}. Paying saves the card.`
      : `I'll email you an invoice for ${amount} before ${day(plan.paidThrough)}.`;
  };

  const pay = () => {
    if (cardOnly) onPay({ email: email.trim() });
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
          {!cardOnly && (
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
                      {c === "momo"
                        ? "Mobile Money"
                        : plan.method === "invoice"
                          ? "Card, this time only"
                          : "Card"}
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
            disabled={busy || payDisabled || (channel === "momo" && !cardOnly && !network)}
            className={primaryBtn}
            style={{ background: "var(--quote-cta)" }}
          >
            {busy
              ? "Opening the secure window…"
              : cardOnly && plan.periodsPaid === 0
                ? `Pay ${amount} now`
                : `Pay ${amount}`}
          </button>
          {cardOnly && (
            <p className="text-sm text-[var(--text-secondary)]">
              Paystack saves your card for the next payments. We never see your full card number.
            </p>
          )}
        </div>
      )}

      {!cancelled && !page.chargePending && (
        <div className="border-t pt-4 border-[var(--border-subtle)]">
          <PlanMethodSwitch
            key={plan.method}
            plan={plan}
            consentText={page.switchConsent}
            busy={busy}
            disabled={preview}
            cardDisabled={paused}
            onSwitch={onSwitch}
          />
        </div>
      )}

      {!cancelled && (
        <div className="border-t pt-4 border-[var(--border-subtle)]">
          {confirming ? (
            <div className="space-y-3">
              <p className="font-semibold text-[var(--text-primary)]">
                {plan.periodsPaid > 0 && !overdue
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
