import { useEffect, useId, useRef, useState, type ComponentRef, type Ref } from "react";
import {
  LuCheck,
  LuCircleAlert,
  LuCircleCheck,
  LuCreditCard,
  LuLock,
  LuSmartphone,
} from "react-icons/lu";
import { MOMO_NETWORKS, type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import type { PayRequest } from "@/components/MaintenancePlan/PlanStatus";
import type { ClientPlan, PlanMethod, PlanPage } from "@/services/api/maintenancePlan";
import { day, money } from "@/components/MaintenancePlan/planUi";
import { NET_BRAND } from "../pay/payParts";
import PlanSlip, { type SlipStatus } from "./PlanSlip";
import PlanBuddy, { type Mood } from "./PlanBuddy";
import PlanSwitch from "./PlanSwitch";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The sentence under the heading: what happens next. Same words as the live page. */
export function nextLine(page: PlanPage, plan: ClientPlan) {
  const amount = money(plan.amountMinor, plan.currency);
  if (page.chargePending)
    return plan.card
      ? `Your card ending ${plan.card.last4} is being charged ${amount}. This can take up to a day.`
      : `Your card is being charged ${amount}. This can take up to a day.`;
  if (plan.cancelAt)
    return `Cancelled. Your plan runs until ${day(plan.cancelAt)}, with no more charges.`;
  if (plan.status === "scheduled" && !page.payable)
    return `Your plan starts on ${day(plan.startsOn)}. I'll email you that day to pay your first ${plan.period}.`;
  if (plan.status === "scheduled") return `Your first ${plan.period} is due now.`;
  if (plan.status === "overdue")
    return `Your payment of ${amount} is overdue. Pay by ${day(page.stopsOn)} to keep your plan.`;
  if (page.savedCard && plan.card)
    return `Your card ending ${plan.card.last4} will be charged ${amount} on ${day(plan.paidThrough)}.`;
  if (page.payable) return `Your next ${plan.period} is due on ${day(page.dueOn)}.`;
  return plan.method === "card"
    ? `I'll email you a link to pay by card before ${day(plan.paidThrough)}. Paying saves the card.`
    : `I'll email you an invoice for ${amount} before ${day(plan.paidThrough)}.`;
}

/* Stamps stay one short word so they sit beside the amount on a phone. A
   plan that hasn't started has none: the sentence above says when. */
function stampOf(
  page: PlanPage,
  plan: ClientPlan,
): { text: string; status: SlipStatus } | undefined {
  if (plan.cancelAt) return { text: "Ending", status: "quiet" };
  if (plan.status === "overdue") return { text: "Overdue", status: "overdue" };
  if (page.payable) return { text: "Due", status: "due" };
  if (plan.status === "scheduled") return undefined;
  return { text: "Active", status: "active" };
}

/**
 * A plan the client already chose: the slip with where it stands, then on
 * the right paying a period when one is due, how they pay (switch card or
 * invoice) and cancelling, each with its confirm step. Same flow as the live
 * PlanStatus.
 */
export default function PlanManage({
  page,
  plan,
  busy,
  payDisabled,
  preview,
  paused,
  onPay,
  onCancel,
  onSwitch,
  footer,
  printed,
  notice,
  paymentNote,
  farewell = "slip",
  onMood,
}: {
  page: PlanPage;
  plan: ClientPlan;
  busy: boolean;
  /** Admin preview, billing paused or a payment still being checked: no paying. */
  payDisabled: boolean;
  /** Admin preview: no cancelling either. */
  preview: boolean;
  /** Billing paused: no switching to card. */
  paused: boolean;
  onPay: (req: PayRequest) => void;
  onCancel: () => void;
  onSwitch: (method: PlanMethod, consent?: boolean) => void;
  /** The page's error line, kept under the pay button. */
  footer?: React.ReactNode;
  /** A payment just went through: print the slip. */
  printed?: boolean;
  /** "Done. …" after switching how they pay, shown in that section. */
  notice?: string | null;
  /** The payment check while it isn't settled ("Checking…", failed, slow). */
  paymentNote?: string | null;
  /** Preview: which cancel moment to show (A the slip, B the bot). */
  farewell?: "slip" | "buddy";
  /** Tells the page the cancel mood, for the bot beside the heading. */
  onMood?: (mood: Mood) => void;
}) {
  const id = useId();
  const [email, setEmail] = useState(page.clientEmail);
  const [editingEmail, setEditingEmail] = useState(!EMAIL_RE.test(page.clientEmail));
  const [channel, setChannel] = useState<"card" | "momo">("card");
  const [network, setNetwork] = useState<MomoNetwork | null>(null);
  const [confirming, setConfirming] = useState(false);
  const yesRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) yesRef.current?.focus();
    else if (wasConfirming.current) cancelRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  // The cancel moment. Kept: a short "phew"; cancelled while open here: goodbye.
  const [kept, setKept] = useState(false);
  const openedWithCancel = useRef(Boolean(plan.cancelAt));
  const justCancelled = Boolean(plan.cancelAt) && !openedWithCancel.current;
  useEffect(() => {
    if (!kept) return;
    const t = window.setTimeout(() => setKept(false), 3200);
    return () => window.clearTimeout(t);
  }, [kept]);
  const mood: Mood = justCancelled ? "bye" : confirming ? "worried" : kept ? "relieved" : "idle";
  useEffect(() => {
    onMood?.(mood);
  }, [mood, onMood]);

  const amount = money(plan.amountMinor, plan.currency);
  const cancelled = Boolean(plan.cancelAt);
  // A card plan with no card saved yet pays by card, which saves it.
  const cardOnly = plan.method === "card" && !page.savedCard;
  const overdue = plan.status === "overdue";
  const howYouPay = plan.card
    ? `Card ending ${plan.card.last4}`
    : plan.method === "card"
      ? "Card, charged automatically"
      : "Invoice each time";
  const facts: Array<[string, string]> = [["How you pay", howYouPay]];
  if (plan.status === "scheduled") facts.push(["Starts", day(plan.startsOn)]);
  else if (plan.paidThrough) facts.push(["Paid until", day(plan.paidThrough)]);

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
    <div className="pay-grid">
      <PlanSlip
        label="Your plan"
        amount={amount}
        of={`${plan.name}, every ${plan.period}`}
        facts={facts}
        stamp={stampOf(page, plan)}
        printed={printed}
        mood={mood}
        scissors={farewell === "slip"}
      ></PlanSlip>

      <div className="pay-panel pl-panel">
        {page.payable && (
          <section className="pl-section" aria-labelledby={`${id}-pay`}>
            <h2 id={`${id}-pay`} className="pay-sub">
              {plan.periodsPaid === 0
                ? `Pay your first ${plan.period}`
                : overdue
                  ? `Pay the overdue ${plan.period}`
                  : `Pay your next ${plan.period}`}
            </h2>
            {!cardOnly && (
              <fieldset>
                <legend className="pl-legend">Pay with</legend>
                <div className="bf-tiles pay-tiles pl-tiles">
                  {(["card", "momo"] as const).map((c) => {
                    const Icon = c === "momo" ? LuSmartphone : LuCreditCard;
                    return (
                      <label key={c} className="bf-tile pay-tile">
                        <input
                          type="radio"
                          name={`${id}-channel`}
                          checked={channel === c}
                          onChange={() => setChannel(c)}
                        />
                        <Icon className="bf-tile-icon" aria-hidden="true" />
                        <span>
                          {c === "momo"
                            ? "Mobile Money"
                            : plan.method === "invoice"
                              ? "Card, this time only"
                              : "Card"}
                        </span>
                        <span className="bf-tile-sub">
                          {c === "momo" ? "MTN, Telecel, AT" : "Visa, Mastercard, Verve"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {!cardOnly && channel === "momo" && (
              <fieldset className="pay-nets">
                <legend className="pl-legend">Your network</legend>
                <div className="pay-net-list">
                  {MOMO_NETWORKS.map((n) => (
                    <label key={n.id} className="bf-tile pay-net">
                      <input
                        type="radio"
                        name={`${id}-net`}
                        checked={network === n.id}
                        onChange={() => setNetwork(n.id)}
                      />
                      <img
                        className="pay-net-mark"
                        src={NET_BRAND[n.id].logo}
                        alt=""
                        width={36}
                        height={36}
                        aria-hidden="true"
                      />
                      <span>{NET_BRAND[n.id].name}</span>
                      <span className="pay-net-tick" aria-hidden="true">
                        <LuCheck />
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="pay-go">
              {editingEmail ? (
                <div className="hl-field pay-email">
                  <label htmlFor={`${id}-email`} className="hl-label">
                    Email for the receipt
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
              ) : (
                <p className="pay-receipt">
                  Receipt goes to <strong>{email}</strong> ·{" "}
                  <button
                    type="button"
                    className="link pay-change"
                    aria-label={`Change receipt email, ${email}`}
                    onClick={() => setEditingEmail(true)}
                  >
                    Change
                  </button>
                </p>
              )}
              <button
                type="button"
                className="rd-btn rd-btn-primary pay-btn"
                onClick={pay}
                aria-busy={busy || undefined}
                disabled={busy || payDisabled || (channel === "momo" && !cardOnly && !network)}
              >
                {busy ? (
                  <>
                    <span className="pay-spin" aria-hidden="true" />
                    Opening the secure window&hellip;
                  </>
                ) : cardOnly && plan.periodsPaid === 0 ? (
                  `Pay ${amount} now`
                ) : (
                  `Pay ${amount}`
                )}
              </button>
              {paymentNote && <p className="pay-note pay-swap">{paymentNote}</p>}
              {footer}
              <p className="pay-hint pay-safe">
                <LuLock aria-hidden="true" />
                {cardOnly
                  ? "Paystack saves your card for the next payments. We never see your full card number."
                  : "Paystack handles your card and Mobile Money details. We never see them."}
              </p>
            </div>
          </section>
        )}

        {plan.note === "Card can't be charged again" && (
          <p className="pay-hint">
            Your bank doesn&apos;t allow repeat charges on that card, so you&apos;ll get an invoice
            before each payment instead.
          </p>
        )}

        {!cancelled && !page.chargePending && (
          <section className="pl-section" aria-labelledby={`${id}-how`}>
            <h2 id={`${id}-how`} className="pay-sub">
              How you pay
            </h2>
            {notice && (
              <p className="pl-done pay-swap">
                <LuCircleCheck aria-hidden="true" />
                <span>{notice}</span>
              </p>
            )}
            <PlanSwitch
              key={plan.method}
              plan={plan}
              consentText={page.switchConsent}
              busy={busy}
              disabled={preview}
              cardDisabled={paused}
              onSwitch={onSwitch}
            />
          </section>
        )}

        {!cancelled && (
          <section className="pl-section" aria-labelledby={`${id}-end`}>
            <h2 id={`${id}-end`} className="pay-sub">
              Cancel
            </h2>
            {farewell === "buddy" && mood !== "idle" && <PlanBuddy mood={mood} where="inline" />}
            {confirming ? (
              <div role="group" aria-labelledby={`${id}-cq`} className="pl-confirm">
                <p id={`${id}-cq`} className="pl-confirm-q">
                  {plan.periodsPaid > 0 && !overdue
                    ? `Cancel your plan? It keeps running until ${day(plan.paidThrough)}, then stops. Nothing is refunded.`
                    : "Cancel your plan? It ends now."}
                </p>
                <div className="pl-actions">
                  <button
                    ref={yesRef}
                    type="button"
                    className="rd-btn rd-btn-secondary"
                    disabled={busy || preview}
                    onClick={onCancel}
                  >
                    Yes, cancel
                  </button>
                  <button
                    type="button"
                    className="rd-btn rd-btn-primary"
                    onClick={() => {
                      setConfirming(false);
                      setKept(true);
                    }}
                  >
                    Keep plan
                  </button>
                </div>
              </div>
            ) : (
              <>
                {kept && (
                  <p className="pl-done pay-swap" role="status">
                    <LuCircleCheck aria-hidden="true" />
                    <span>Phew. Your site stays looked after.</span>
                  </p>
                )}
                <button
                  ref={cancelRef}
                  type="button"
                  className="rd-btn rd-btn-secondary"
                  disabled={preview}
                  onClick={() => setConfirming(true)}
                >
                  Cancel plan
                </button>
              </>
            )}
          </section>
        )}

        {justCancelled && (
          <section className="pl-section pl-bye pay-swap" aria-labelledby={`${id}-bye`}>
            {farewell === "buddy" && <PlanBuddy mood="bye" where="inline" />}
            <h2 id={`${id}-bye`} className="pl-bye-title" tabIndex={-1}>
              We&rsquo;re sorry to see you go
            </h2>
            <p className="pay-hint">
              Thank you for letting me look after {page.title}. If you change your mind, you can
              choose a plan again here once this one ends.
            </p>
          </section>
        )}

        {!page.payable && paymentNote && <p className="pay-note pay-swap">{paymentNote}</p>}
        {!page.payable && footer}
      </div>
    </div>
  );
}

/** For the page: an error line in the new look. */
export function PlanProblem({
  text,
  innerRef,
}: {
  text: string | null;
  innerRef: Ref<ComponentRef<"p">>;
}) {
  return (
    <div>
      {text && (
        <p ref={innerRef} tabIndex={-1} role="alert" className="hl-field-error pl-problem">
          <LuCircleAlert aria-hidden="true" />
          <span>{text}</span>
        </p>
      )}
    </div>
  );
}
