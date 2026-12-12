import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { LuArrowLeft, LuCheck } from "react-icons/lu";
import QuoteShell from "./QuoteShell";
import { checkStagePayment, fetchClientQuote } from "@/services/api/quotes";
import { BillCard, useCountUp, usePrinted } from "@/redesign/pay/payParts";
import { Burst } from "@/redesign/pay/PaidMoment";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import type { ClientQuote, PaymentCheckState } from "@/types/quote";

const POLL_MS = 5000;
const GIVE_UP_MS = 5 * 60 * 1000;

export default function PaidPage() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  const reference = params.get("reference") || "";
  const [state, setState] = useState<PaymentCheckState | "slow" | "checking">("checking");
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  // The quote, for the printed bill. Only fetched once the payment is paid on
  // an unlocked browser; if it doesn't load, the page still says paid.
  const [quote, setQuote] = useState<ClientQuote | null>(null);

  useEffect(() => {
    if (!reference) return;
    let stop = false;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const result = await checkStagePayment(token, reference).catch(() => null);
      if (stop) return;
      if (result && result.state !== "pending") {
        setState(result.state);
        setReceiptPath(result.receiptPath);
        return;
      }
      if (Date.now() - startedAt > GIVE_UP_MS) {
        setState("slow");
        return;
      }
      setState("pending");
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [token, reference]);

  // No receipt path means this browser isn't unlocked (a new device after
  // Paystack), so the quote would answer locked: don't ask for it.
  useEffect(() => {
    if (state !== "paid" || !receiptPath) return;
    let stop = false;
    fetchClientQuote(token, { preview: true })
      .then(({ quote: q }) => {
        if (!stop) setQuote(q);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [state, receiptPath, token]);

  const back = (
    <Link className="rd-btn rd-btn-secondary" to={`/q/${token}`}>
      <LuArrowLeft aria-hidden="true" /> Back to your quote
    </Link>
  );

  if (reference && state === "paid") {
    const stage =
      quote && receiptPath ? quote.stages.find((s) => s.receiptPath === receiptPath) : undefined;
    const actions = receiptPath ? (
      <div className="pay-done-actions">
        <Link className="rd-btn rd-btn-primary" to={receiptPath}>
          View receipt
        </Link>
        {back}
      </div>
    ) : (
      <div className="pay-done-actions">
        <Link className="rd-btn rd-btn-primary" to={`/q/${token}`}>
          Open your quote
        </Link>
      </div>
    );
    if (quote && stage) return <PaidBill quote={quote} stageId={stage.id} actions={actions} />;
    return (
      <Notice
        title="Payment received. Thank you!"
        lede="We've emailed your receipt. You'll hear from us shortly about next steps."
        tick
      >
        {actions}
      </Notice>
    );
  }

  if (!reference)
    return (
      <Notice title="We couldn't find that payment.">
        <div className="pay-done-actions">{back}</div>
      </Notice>
    );

  if (state === "checking" || state === "pending")
    return (
      <Notice
        title="Confirming your payment…"
        lede="This usually takes a few seconds. For Mobile Money, approve the prompt on your phone. Keep this page open."
        busy
      />
    );

  if (state === "slow")
    return (
      <Notice
        title="Still waiting for Paystack"
        lede="If you approved the payment, you don't need to do anything. We'll email your receipt as soon as Paystack confirms it."
      >
        <div className="pay-done-actions">{back}</div>
      </Notice>
    );

  return (
    <Notice
      title={
        state === "duplicate" ? "This stage was already paid" : "The payment didn't go through"
      }
      lede={
        state === "duplicate"
          ? "We've flagged the extra payment and will refund it. No action needed."
          : "Nothing was recorded against your quote. You can try again from your quote page."
      }
    >
      <div className="pay-done-actions">{back}</div>
    </Notice>
  );
}

/** One message with its next step: confirming, not found, still waiting, failed. */
function Notice({
  title,
  lede,
  busy = false,
  tick = false,
  children,
}: {
  title: string;
  lede?: string;
  busy?: boolean;
  tick?: boolean;
  children?: ReactNode;
}) {
  return (
    <QuoteShell title="Payment" width="narrow">
      {/* Polite live region: the heading changes as Paystack answers. */}
      <div className="pay-intro pay-notice" aria-live="polite" aria-busy={busy || undefined}>
        {busy && <span className="pay-spin pay-notice-mark" aria-hidden="true" />}
        {tick && (
          <span className="pay-notice-mark pay-notice-tick" aria-hidden="true">
            <LuCheck />
          </span>
        )}
        <h1 className="pay-h1">{title}</h1>
        {lede && <p className="pay-lede">{lede}</p>}
      </div>
      {children}
    </QuoteShell>
  );
}

/**
 * Paid, with the quote loaded: the bill prints out of a till printer and is
 * stamped Paid, then "Paid so far" counts up to include this payment. The
 * same bill the client saw on the pay page.
 */
export function PaidBill({
  quote,
  stageId,
  actions,
  celebrate = false,
}: {
  quote: ClientQuote;
  stageId: string;
  actions: ReactNode;
  /** Throws paper confetti as the stamp lands (design preview only for now). */
  celebrate?: boolean;
}) {
  const id = useId();
  const printed = usePrinted(true);
  const stage = quote.stages.find((s) => s.id === stageId)!;
  const money = (m: number) => formatMinor(m, quote.currency);
  const paidMinor = quote.summary.paidMinor;
  const paidSoFar = useCountUp(paidMinor, printed, Math.max(0, paidMinor - stage.amountMinor));
  const stageNo = quote.stages.findIndex((s) => s.id === stage.id) + 1;
  const nextStage = quote.stages.find((s) => s.state !== "paid");
  const billedTo = quote.clientName
    ? `${quote.clientName}${quote.clientCompany ? `, ${quote.clientCompany}` : ""}`
    : "";

  return (
    <QuoteShell title={`Paid ${stage.label} · ${quote.quoteNumber}`}>
      <div className="pay-intro">
        <p className="mono muted pay-kicker">
          {quote.quoteNumber} · {quote.title} · Stage {stageNo} of {quote.stages.length}
        </p>
        <h1 className="pay-h1">Payment received. Thank you!</h1>
        <p className="pay-lede">
          We&apos;ve emailed your receipt. You&apos;ll hear from us shortly about next steps.
        </p>
      </div>

      <div className="pay-grid">
        <aside
          className={celebrate ? "pay-bill pm-celebrate" : "pay-bill"}
          aria-labelledby={`${id}-bill`}
          data-state="paid"
        >
          {celebrate && <Burst />}
          {/* The receipt prints down out of a till printer, top line first,
              tears off, and the printer lifts away. Decoration only. */}
          <div className="pay-printer" aria-hidden="true">
            <div className="pay-printer-body">
              <span className="pay-printer-seam" />
              <span className="pay-printer-mark">oceaniccoder</span>
              <span className="pay-printer-led" />
              <span className="pay-printer-key" />
            </div>
          </div>
          <div className="pay-feed">
            <div className="pay-paper">
              <span className="pay-stamp" aria-hidden="true">
                Paid
              </span>
              <h2 id={`${id}-bill`} className="pay-bill-label">
                You paid
              </h2>
              <p className="pay-bill-amount">{money(stage.amountMinor)}</p>
              <p className="pay-bill-of">
                {stage.label} · {stage.percent}% of {money(quote.totalMinor)}
              </p>

              <dl className="pay-facts">
                <div>
                  <dt>Invoice</dt>
                  <dd className="mono">{stage.invoiceNumber}</dd>
                </div>
                <div>
                  <dt>Project</dt>
                  <dd>{quote.title}</dd>
                </div>
                {billedTo && (
                  <div>
                    <dt>Billed to</dt>
                    <dd>{billedTo}</dd>
                  </div>
                )}
              </dl>

              <h3 className="pay-sub">Payment plan</h3>
              <ol className="pay-stages" aria-label="Payment stages">
                {quote.stages.map((s) => {
                  const paid = s.state === "paid";
                  return (
                    <li
                      key={s.id}
                      aria-current={s.id === stage.id ? "step" : undefined}
                      data-now={s.id === stage.id || undefined}
                      data-paid={paid || undefined}
                    >
                      <span className="pay-stage-dot mono" aria-hidden="true">
                        {paid ? <LuCheck /> : s.index + 1}
                      </span>
                      <span className="pay-stage-name">
                        {s.label}
                        <span className="pay-stage-note">
                          {paid
                            ? `Paid${s.paidAt ? ` ${formatDate(s.paidAt)}` : ""}`
                            : nextStage?.id === s.id
                              ? "Next · we'll email you a payment link when it's due"
                              : "Later"}
                        </span>
                      </span>
                      <span className="pay-stage-amt mono">{money(s.amountMinor)}</span>
                    </li>
                  );
                })}
              </ol>

              <dl className="pay-totals">
                <div>
                  <dt>Quote total</dt>
                  <dd className="mono">{money(quote.totalMinor)}</dd>
                </div>
                <div>
                  <dt>Paid so far</dt>
                  {/* Screen readers get the final amount once, not every
                      step of the count. */}
                  <dd className="mono" data-counting>
                    <span aria-hidden="true">{money(Math.round(paidSoFar))}</span>
                    <span className="sr-only">{money(paidMinor)}</span>
                  </dd>
                </div>
                <div className="pay-totals-end">
                  <dt>Left to pay</dt>
                  <dd className="mono">{money(quote.summary.balanceMinor)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </aside>

        <section className="pay-panel pay-done" aria-labelledby={`${id}-next`}>
          <BillCard
            method="card"
            network={null}
            status="paid"
            amount={money(stage.amountMinor)}
            holder={quote.clientName}
            quoteNumber={quote.quoteNumber}
            invoiceNumber={stage.invoiceNumber}
            stageLabel={stage.label}
          />
          <div className="pay-swap">
            <h2 id={`${id}-next`} className="sr-only">
              What&rsquo;s next
            </h2>
            {actions}
          </div>
        </section>
      </div>
    </QuoteShell>
  );
}
