import { useEffect, useId, useRef, useState, type ComponentRef, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FaApple, FaWhatsapp } from "react-icons/fa";
import {
  LuArrowLeft,
  LuCheck,
  LuCircleAlert,
  LuCreditCard,
  LuLandmark,
  LuLock,
  LuMail,
  LuSmartphone,
} from "react-icons/lu";
import QuoteShell, { QuoteError, QuoteLoading } from "./QuoteShell";
import InactiveLink from "./InactiveLink";
import { LockedQuote } from "./QuoteAccessGate";
import { MOMO_NETWORKS, type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import { BillCard, CopyRow, NET_BRAND } from "@/redesign/pay/payParts";
import { previewQuery, useClientQuote } from "./useClientQuote";
import { startStagePayment, checkStagePayment, isLockedError } from "@/services/api/quotes";
import { openPaystack } from "./paystackCheckout";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import { PAYMENT_CONFIG } from "@/config/payment";
import type { PayMethod } from "@/types/quote";

/** Bank transfer is settled by hand, so it never reaches Paystack. */
type UiMethod = PayMethod | "bank";

const METHODS: { id: UiMethod; label: string; sub: string; Icon: typeof LuCreditCard }[] = [
  { id: "card", label: "Card", sub: "Visa, Mastercard, Verve", Icon: LuCreditCard },
  { id: "momo", label: "Mobile Money", sub: "MTN, Telecel, AT", Icon: LuSmartphone },
  { id: "apple_pay", label: "Apple Pay", sub: "Face ID or Touch ID", Icon: FaApple },
  { id: "bank", label: "Bank transfer", sub: "We send the details", Icon: LuLandmark },
];
const APPLE_PAY = import.meta.env.VITE_APPLE_PAY_ENABLED === "true";
const TEST_MODE = String(import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || "").startsWith("pk_test_");
/** Same check as /api/quote-pay. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CheckoutPage() {
  const { token = "", stageId = "" } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = useId();
  const admin = params.get("preview") === "admin";
  const query = previewQuery(admin);
  const { state, reload, unlocked, lock } = useClientQuote(token, { preview: true, admin });
  const [method, setMethod] = useState<UiMethod>("card");
  const [network, setNetwork] = useState<MomoNetwork | null>(null);
  // The receipt email starts as the quote's. Changing it only affects this
  // payment's receipt: it goes to Paystack and the payment record, never
  // back onto the quote.
  const [email, setEmail] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailBad, setEmailBad] = useState(false);
  const [lastRef, setLastRef] = useState<string | null>(null);
  // Paystack's own page, offered when its checkout window is slow to appear.
  const [hostedUrl, setHostedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const attemptRef = useRef<{ stopped: boolean } | null>(null);
  const emailRef = useRef<ComponentRef<"input">>(null);
  const netsRef = useRef<ComponentRef<"fieldset">>(null);
  const nextRef = useRef<ComponentRef<"div">>(null);
  const chose = useRef(false);

  const seeded = useRef(false);
  useEffect(() => {
    if (state.kind !== "ok" || seeded.current) return;
    seeded.current = true;
    setEmail(state.quote.clientEmail);
  }, [state]);
  // Focus the email field once the client asks to change it.
  useEffect(() => {
    if (editingEmail) emailRef.current?.focus();
  }, [editingEmail]);
  // After a choice, bring the next step into view if it's below the fold: the
  // networks while Mobile Money still needs one, otherwise Pay or the bank details.
  useEffect(() => {
    if (!chose.current) return;
    const target = method === "momo" && !network ? netsRef.current : nextRef.current;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    target?.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [method, network]);
  useEffect(
    () => () => {
      if (attemptRef.current) attemptRef.current.stopped = true;
    },
    [],
  );

  if (state.kind === "loading")
    return (
      <QuoteShell title="Payment">
        <QuoteLoading />
      </QuoteShell>
    );
  if (state.kind === "inactive")
    return (
      <QuoteShell title="Link not active" width="narrow">
        <InactiveLink />
      </QuoteShell>
    );
  if (state.kind === "locked")
    return (
      <LockedQuote
        token={token}
        onUnlocked={unlocked}
        onRetry={reload}
        admin={admin}
        cookieBlocked={state.cookieBlocked}
      />
    );
  if (state.kind === "error")
    return (
      <QuoteShell title="Payment">
        <QuoteError message={state.message} onRetry={reload} />
      </QuoteShell>
    );

  const { quote } = state;
  const stage = quote.stages.find((s) => s.id === stageId);
  if (!stage || stage.state !== "due" || quote.status !== "accepted")
    return <Navigate to={`/q/${token}${query}`} replace />;

  const money = (m: number) => formatMinor(m, quote.currency);
  const methods = METHODS.filter((m) => m.id !== "apple_pay" || APPLE_PAY);
  const paidUrl = (reference: string) =>
    `/q/${token}/paid?reference=${encodeURIComponent(reference)}`;
  // With no email on the quote, the field is open from the start.
  const askEmail = editingEmail || !quote.clientEmail.trim();

  const choose = (next: UiMethod) => {
    chose.current = true;
    setMethod(next);
    setNote(null);
  };

  const pay = async (e: FormEvent) => {
    e.preventDefault();
    if (method === "bank" || busy) return;
    // The server has no admin bypass for paying; say so instead of a lock screen.
    if (admin) {
      setNote({ tone: "info", text: "Preview only: payments are turned off here." });
      return;
    }
    if (method === "momo" && !network) {
      setNote({ tone: "error", text: "Choose your Mobile Money network first." });
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setEditingEmail(true);
      setEmailBad(true);
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setNote(null);
    setHostedUrl(null);
    if (attemptRef.current) attemptRef.current.stopped = true;
    const attempt = { stopped: false };
    attemptRef.current = attempt;
    let started: Awaited<ReturnType<typeof startStagePayment>>;
    try {
      started = await startStagePayment({
        token,
        stageId: stage.id,
        method,
        email: email.trim(),
        ...(method === "momo" && network ? { network } : {}),
      });
    } catch (err) {
      if (attempt.stopped) return;
      setBusy(false);
      // The unlock ended while the page was open (New link, Revise, 30 days).
      if (isLockedError(err)) {
        lock();
        return;
      }
      setNote({
        tone: "error",
        text: err instanceof Error ? err.message : "We couldn't start the payment.",
      });
      return;
    }
    setLastRef(started.reference);
    await openPaystack(started, attempt, {
      onSlow: setHostedUrl,
      onPaid: () => navigate(paidUrl(started.reference), { replace: true }),
      onCancel: () => {
        setBusy(false);
        setNote({
          tone: "info",
          text: "Payment window closed. Nothing was charged. You can try again when you're ready.",
        });
      },
      onError: () => {
        setBusy(false);
        setNote({ tone: "error", text: "The payment window had a problem. Please try again." });
      },
      isPaid: async () => {
        const result = await checkStagePayment(token, started.reference).catch(() => null);
        return Boolean(result && result.state === "paid");
      },
    });
  };

  // For when the payment window closed oddly: look the payment up ourselves.
  const recheck = async () => {
    if (!lastRef) return;
    setBusy(true);
    const result = await checkStagePayment(token, lastRef).catch(() => null);
    setBusy(false);
    if (result && result.state === "paid") {
      navigate(paidUrl(lastRef), { replace: true });
      return;
    }
    setNote({
      tone: "info",
      text: "We haven't seen the payment yet. If you were charged, give it a minute and check again.",
    });
  };

  const first = (quote.clientName || "").trim().split(/\s+/)[0];
  const stageNo = quote.stages.findIndex((s) => s.id === stage.id) + 1;
  const nextStage = quote.stages.find((s) => s.index > stage.index && s.state !== "paid");
  const billedTo = quote.clientName
    ? `${quote.clientName}${quote.clientCompany ? `, ${quote.clientCompany}` : ""}`
    : "";
  const whatsapp = quote.contact.whatsapp
    ? `https://wa.me/${quote.contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
        `Hi, I'd like to pay ${stage.invoiceNumber} (${money(stage.amountMinor)}) by bank transfer.`,
      )}`
    : "";
  const mailto = `mailto:${quote.contact.email || "hello@oceaniccoder.dev"}?subject=${encodeURIComponent(
    `Bank transfer for ${stage.invoiceNumber}`,
  )}`;

  return (
    <QuoteShell title={`Pay ${stage.label} · ${quote.quoteNumber}`}>
      {TEST_MODE && (
        <p role="note" className="pay-note" data-tone="info">
          Test mode: no real money will move.
        </p>
      )}
      <div className="pay-intro">
        <p className="mono muted pay-kicker">
          {quote.quoteNumber} · {quote.title} · Stage {stageNo} of {quote.stages.length}
        </p>
        <h1 className="pay-h1">
          Pay the {stage.label.toLowerCase()}
          {first ? `, ${first}` : ""}
        </h1>
        <p className="pay-lede">
          Choose how you&rsquo;d like to pay. You can pay from anywhere, in{" "}
          {quote.currency === "GHS" ? "Ghana cedis" : "US dollars"}.
        </p>
      </div>

      <div className="pay-grid">
        {/* A paper receipt: the torn edge is CSS, the shadow sits on the aside. */}
        <aside className="pay-bill" aria-labelledby={`${id}-bill`}>
          <div className="pay-feed">
            <div className="pay-paper">
              <h2 id={`${id}-bill`} className="pay-bill-label">
                You&rsquo;re paying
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
                {stage.dueBy && (
                  <div>
                    <dt>Due</dt>
                    <dd>
                      {formatDate(stage.dueBy)}
                      {stage.overdue && <strong className="pay-overdue"> · Overdue</strong>}
                    </dd>
                  </div>
                )}
              </dl>

              <h3 className="pay-sub">Payment plan</h3>
              <ol className="pay-stages" aria-label="Payment stages">
                {quote.stages.map((s) => {
                  const current = s.id === stage.id;
                  const paid = s.state === "paid";
                  return (
                    <li
                      key={s.id}
                      aria-current={current ? "step" : undefined}
                      data-now={current || undefined}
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
                            : current
                              ? "Paying now"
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
                  <dd className="mono">{money(quote.summary.paidMinor)}</dd>
                </div>
                <div className="pay-totals-end">
                  <dt>Left after this payment</dt>
                  <dd className="mono">{money(quote.summary.balanceMinor - stage.amountMinor)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </aside>

        <form className="pay-panel" aria-labelledby={`${id}-how`} onSubmit={pay} noValidate>
          <fieldset className="pay-methods">
            <legend id={`${id}-how`} className="pay-sub">
              Choose how to pay
            </legend>
            <div className="bf-tiles pay-tiles">
              {methods.map(({ id: m, label, sub, Icon }) => (
                <label key={m} className="bf-tile pay-tile">
                  <input
                    type="radio"
                    name={`${id}-method`}
                    value={m}
                    checked={method === m}
                    onChange={() => choose(m)}
                  />
                  <Icon className="bf-tile-icon" aria-hidden="true" />
                  <span>{label}</span>
                  <span className="bf-tile-sub">{sub}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <BillCard
            method={method}
            network={network}
            status={busy ? "busy" : undefined}
            amount={money(stage.amountMinor)}
            holder={quote.clientName}
            quoteNumber={quote.quoteNumber}
            invoiceNumber={stage.invoiceNumber}
            stageLabel={stage.label}
          />

          {method === "momo" && (
            <fieldset className="pay-nets" ref={netsRef}>
              <legend className="pay-sub">Your network</legend>
              <div className="pay-net-list">
                {MOMO_NETWORKS.map((n) => (
                  <label key={n.id} className="bf-tile pay-net">
                    <input
                      type="radio"
                      name={`${id}-net`}
                      value={n.id}
                      checked={network === n.id}
                      onChange={() => {
                        chose.current = true;
                        setNetwork(n.id);
                        setNote(null);
                      }}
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
              <p className="pay-hint">
                {network
                  ? `Paystack's secure window asks for your number. Then approve ${money(stage.amountMinor)} on your phone.`
                  : "Choose your network, then tap Pay."}
              </p>
            </fieldset>
          )}

          {method === "bank" ? (
            <div className="pay-bank" ref={nextRef}>
              <dl>
                {PAYMENT_CONFIG.bankName && (
                  <div className="pay-bank-row">
                    <dt>Bank</dt>
                    <dd>{PAYMENT_CONFIG.bankName}</dd>
                  </div>
                )}
                {PAYMENT_CONFIG.bankAccountName && (
                  <div className="pay-bank-row">
                    <dt>Account name</dt>
                    <dd>{PAYMENT_CONFIG.bankAccountName}</dd>
                  </div>
                )}
                {PAYMENT_CONFIG.bankAccountNumber && (
                  <CopyRow label="Account number" value={PAYMENT_CONFIG.bankAccountNumber} />
                )}
                {PAYMENT_CONFIG.bankSortCode && (
                  <CopyRow label="Sort code" value={PAYMENT_CONFIG.bankSortCode} />
                )}
                <CopyRow label="Amount" value={money(stage.amountMinor)} />
                <CopyRow label="Reference" value={stage.invoiceNumber} />
              </dl>
              <p className="pay-hint">
                Use <strong className="mono">{stage.invoiceNumber}</strong> as the reference. Once
                the money arrives we record it and email your receipt. Send us a message after you
                pay so we can look out for it.
              </p>
              <div className="pay-bank-actions">
                {whatsapp && (
                  <a
                    className="rd-btn rd-btn-primary"
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FaWhatsapp aria-hidden="true" /> Message on WhatsApp
                  </a>
                )}
                <a
                  className={`rd-btn ${whatsapp ? "rd-btn-secondary" : "rd-btn-primary"}`}
                  href={mailto}
                >
                  <LuMail aria-hidden="true" /> Email us
                </a>
              </div>
            </div>
          ) : (
            <div className="pay-go" ref={nextRef}>
              {askEmail ? (
                <div className="hl-field pay-email">
                  <label htmlFor={`${id}-email`} className="hl-label">
                    Email for your receipt
                  </label>
                  <input
                    id={`${id}-email`}
                    ref={emailRef}
                    className="hl-input"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    aria-invalid={emailBad || undefined}
                    aria-describedby={`${id}-email-hint`}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailBad(false);
                    }}
                  />
                  {emailBad ? (
                    <p id={`${id}-email-hint`} className="hl-field-error">
                      <LuCircleAlert aria-hidden="true" />
                      <span>Enter a valid email for your receipt.</span>
                    </p>
                  ) : (
                    <p id={`${id}-email-hint`} className="hl-hint">
                      Only this payment&rsquo;s receipt goes here. Your quote stays as it is.
                    </p>
                  )}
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
              {note && (
                <p
                  className="pay-note pay-swap"
                  data-tone={note.tone}
                  role={note.tone === "error" ? "alert" : "status"}
                >
                  {note.text}
                  {lastRef && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="link pay-change"
                        onClick={() => void recheck()}
                        disabled={busy}
                      >
                        I've paid, check now
                      </button>
                    </>
                  )}
                </p>
              )}
              <button
                type="submit"
                className="rd-btn rd-btn-primary pay-btn"
                aria-busy={busy || undefined}
                aria-disabled={busy || undefined}
              >
                {busy ? (
                  <>
                    <span className="pay-spin" aria-hidden="true" />
                    Opening the secure window&hellip;
                  </>
                ) : (
                  `Pay ${money(stage.amountMinor)}`
                )}
              </button>
              {busy && hostedUrl && (
                <p className="pay-hint" role="status">
                  Taking a while? <a href={hostedUrl}>Open Paystack's secure page</a>
                </p>
              )}
              <p className="pay-hint pay-safe">
                <LuLock aria-hidden="true" />
                Paystack handles your card and Mobile Money details. We never see them.
              </p>
            </div>
          )}

          <Link className="arrow-link pay-back" to={`/q/${token}${query}`}>
            <LuArrowLeft aria-hidden="true" /> Back to the quote
          </Link>
        </form>
      </div>
    </QuoteShell>
  );
}
