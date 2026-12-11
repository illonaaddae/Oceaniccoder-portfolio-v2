import { useEffect, useId, useRef, useState, type ComponentRef } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  LuArrowLeft,
  LuCheck,
  LuCircleAlert,
  LuCircleCheck,
  LuCreditCard,
  LuLandmark,
  LuLock,
  LuMail,
  LuSmartphone,
} from "react-icons/lu";
import { MOMO_NETWORKS, type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import { PAYMENT_CONFIG } from "@/config/payment";
import { PERSON } from "../data";
import { RdModeContext, useRdTheme } from "../shared";
import { ThemeButton } from "../code/Header";
import { BillCard, CopyRow, NET_BRAND, type CardStatus } from "./payParts";
import "./pay.css";

/*
 * Design preview of the quote checkout (/q/:token/pay/:stageId) in the new
 * look. Same flow as the live page: the bill on the left; on the right the
 * three ways to pay, the OceanicCoder card carrying the client's bill, the
 * Mobile Money networks, the bank details. Sample data only: nothing here
 * talks to Paystack or the API. Once the look is agreed, the live
 * CheckoutPage gets this markup and keeps its own logic and tests.
 */

type Method = "card" | "momo" | "bank";

const SAMPLE = {
  quoteNumber: "Q-2026-0001",
  invoiceNumber: "Q-2026-0001-INV-1",
  title: "Online store",
  clientName: "Kofi Mensah",
  clientCompany: "Sample Ltd",
  clientEmail: "kofi@example.com",
  total: 10_000,
  paid: 0,
  stages: [
    { id: "deposit", label: "Deposit", percent: 60, amount: 6_000 },
    { id: "balance", label: "Balance", percent: 40, amount: 4_000 },
  ],
};

const STAGE = SAMPLE.stages[0];
const ghs = (n: number) =>
  `GHS ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CARD_DATA = {
  amount: ghs(STAGE.amount),
  holder: SAMPLE.clientName,
  quoteNumber: SAMPLE.quoteNumber,
  invoiceNumber: SAMPLE.invoiceNumber,
  stageLabel: STAGE.label,
};

const METHODS: Array<{ id: Method; label: string; sub: string; Icon: typeof LuCreditCard }> = [
  { id: "card", label: "Card", sub: "Visa, Mastercard, Verve", Icon: LuCreditCard },
  { id: "momo", label: "Mobile Money", sub: "MTN, Telecel, AT", Icon: LuSmartphone },
  { id: "bank", label: "Bank transfer", sub: "We send the details", Icon: LuLandmark },
];

/** Counts up to a number once `run` turns on; jumps straight there with reduced motion. */
function useCountUp(target: number, run: boolean, from = 0) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (!run) {
      setValue(from);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setValue(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, run, from]);
  return value;
}

/** Matches the pay-print animation in pay.css. */
const PRINT_MS = 2500;

/** True once the receipt has finished printing (straight away under reduced motion). */
function usePrinted(paid: boolean) {
  const [printed, setPrinted] = useState(false);
  useEffect(() => {
    if (!paid) {
      setPrinted(false);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPrinted(true);
      return;
    }
    const t = window.setTimeout(() => setPrinted(true), PRINT_MS);
    return () => window.clearTimeout(t);
  }, [paid]);
  return printed;
}

/*
 * What Pay does, as on the live page: the button says it's opening Paystack's
 * secure window; Paystack takes the details; then "Confirming your payment…"
 * and "Payment received". Paystack's window is theirs and can't be styled, so
 * here a stand-in dialog plays its part. Closing it gives the live "Nothing
 * was charged" note with "I've paid, check now".
 */
type Phase = "idle" | "opening" | "window" | "confirming" | "paid" | "closed";

/** Same check as /api/quote-pay. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CheckoutPreview() {
  const { resolved, choose } = useRdTheme();
  const id = useId();
  const [method, setMethod] = useState<Method>("card");
  const [network, setNetwork] = useState<MomoNetwork | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [bankSent, setBankSent] = useState(false);
  // The receipt email starts as the quote's. Changing it only affects this
  // payment's receipt (as on the live page: it goes to Paystack and the
  // payment record, never back onto the quote).
  const [email, setEmail] = useState(SAMPLE.clientEmail);
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailBad, setEmailBad] = useState(false);
  const emailRef = useRef<ComponentRef<"input">>(null);
  useEffect(() => {
    if (editingEmail) emailRef.current?.focus();
  }, [editingEmail]);
  const dialogRef = useRef<ComponentRef<"dialog">>(null);
  const headRef = useRef<ComponentRef<"h1">>(null);
  const payRef = useRef<ComponentRef<"button">>(null);
  const netsRef = useRef<ComponentRef<"fieldset">>(null);
  const nextRef = useRef<ComponentRef<"div">>(null);
  const chose = useRef(false);
  // After a choice, bring the next step into view if it's below the fold: the
  // networks while Mobile Money still needs one, otherwise Pay or the bank details.
  useEffect(() => {
    if (!chose.current) return;
    const target = method === "momo" && !network ? netsRef.current : nextRef.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [method, network]);
  const checkRef = useRef<ComponentRef<"h2">>(null);
  const timers = useRef<number[]>([]);
  const firstName = SAMPLE.clientName.split(" ")[0];
  const after = SAMPLE.total - SAMPLE.paid - STAGE.amount;
  const paid = phase === "paid";
  const done = paid || bankSent;
  // Once paid, the receipt prints out of the slot; the totals count up after it's out.
  const printed = usePrinted(paid);
  const paidSoFar = useCountUp(SAMPLE.paid + STAGE.amount, printed, SAMPLE.paid);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);
  // The page's news is in the heading; move focus there when it changes.
  useEffect(() => {
    if (done) headRef.current?.focus();
  }, [done]);
  // Keep focus on what's on screen as the panel swaps: the checking line, then Pay again.
  useEffect(() => {
    if (phase === "confirming") checkRef.current?.focus();
    if (phase === "closed") payRef.current?.focus();
  }, [phase]);

  const pay = () => {
    if (phase === "opening" || phase === "confirming") return;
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
    setNote(null);
    setPhase("opening");
    later(() => {
      setPhase("window");
      dialogRef.current?.showModal();
    }, 1100);
  };
  const confirm = (found: boolean) => {
    setPhase("confirming");
    later(() => {
      if (found) {
        setPhase("paid");
        return;
      }
      setPhase("closed");
      setNote({
        tone: "info",
        text: "We haven't seen the payment yet. If you were charged, give it a minute and check again.",
      });
    }, 1800);
  };
  const onDialogClose = () => {
    if (dialogRef.current?.returnValue === "paid") {
      confirm(true);
      return;
    }
    setPhase("closed");
    setNote({
      tone: "info",
      text: "Payment window closed. Nothing was charged. You can try again when you're ready.",
    });
  };
  const restart = () => {
    setPhase("idle");
    setNote(null);
    setBankSent(false);
  };

  const cardStatus: CardStatus | undefined =
    phase === "opening" || phase === "window"
      ? "busy"
      : phase === "confirming"
        ? "checking"
        : paid
          ? "paid"
          : undefined;

  return (
    <RdModeContext.Provider value={resolved}>
      <div className="rd code pay" data-niche="code" data-mode={resolved}>
        <Helmet>
          <title>{`Pay the ${STAGE.label.toLowerCase()} · ${SAMPLE.quoteNumber}`}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>

        <header className="c-head">
          <div className="c-head-row">
            <span className="c-head-name">Illona Addae</span>
            <div className="c-head-end">
              <a className="pay-head-mail" href={`mailto:${PERSON.email}`}>
                {PERSON.email}
              </a>
              <ThemeButton resolved={resolved} choose={choose} />
            </div>
          </div>
        </header>

        <main id="rd-main" tabIndex={-1} className="wrap pay-page">
          <div className="pay-intro" key={done ? "done" : "pay"} data-swap={done || undefined}>
            <p className="mono muted pay-kicker">
              {SAMPLE.quoteNumber} · {SAMPLE.title} · Stage 1 of {SAMPLE.stages.length}
            </p>
            <h1 className="pay-h1" ref={headRef} tabIndex={-1}>
              {paid
                ? "Payment received. Thank you!"
                : bankSent
                  ? `Thanks, ${firstName}. We'll look out for it`
                  : `Pay the ${STAGE.label.toLowerCase()}, ${firstName}`}
            </h1>
            <p className="pay-lede">
              {paid
                ? "We've emailed your receipt. You'll hear from us shortly about next steps."
                : bankSent
                  ? "Once the money arrives we record it and email your receipt."
                  : "Choose how you’d like to pay. You can pay from anywhere, in Ghana cedis."}
            </p>
          </div>

          <div className="pay-grid">
            <aside
              id="receipt"
              className="pay-bill"
              aria-labelledby={`${id}-bill`}
              data-state={paid ? "paid" : bankSent ? "sent" : undefined}
            >
              {/* Paid: the receipt prints down out of a till printer, top line
                  first, tears off, and the printer lifts away. Decoration only. */}
              {paid && (
                <div className="pay-printer" aria-hidden="true">
                  <div className="pay-printer-body">
                    <span className="pay-printer-seam" />
                    <span className="pay-printer-mark">oceaniccoder</span>
                    <span className="pay-printer-led" />
                    <span className="pay-printer-key" />
                  </div>
                </div>
              )}
              {/* A paper receipt: the torn edge is CSS, the shadow sits on the aside. */}
              <div className="pay-feed">
                <div className="pay-paper">
                  {done && (
                    <span className="pay-stamp" aria-hidden="true">
                      {paid ? "Paid" : "Sent"}
                    </span>
                  )}
                  <h2 id={`${id}-bill`} className="pay-bill-label">
                    {paid ? "You paid" : bankSent ? "You sent" : "You’re paying"}
                  </h2>
                  <p className="pay-bill-amount">{ghs(STAGE.amount)}</p>
                  <p className="pay-bill-of">
                    {STAGE.label} · {STAGE.percent}% of {ghs(SAMPLE.total)}
                  </p>

                  <dl className="pay-facts">
                    <div>
                      <dt>Invoice</dt>
                      <dd className="mono">{SAMPLE.invoiceNumber}</dd>
                    </div>
                    <div>
                      <dt>Project</dt>
                      <dd>{SAMPLE.title}</dd>
                    </div>
                    <div>
                      <dt>Billed to</dt>
                      <dd>
                        {SAMPLE.clientName}, {SAMPLE.clientCompany}
                      </dd>
                    </div>
                  </dl>

                  <h3 className="pay-sub">Payment plan</h3>
                  <ol className="pay-stages">
                    {SAMPLE.stages.map((s, i) => (
                      <li
                        key={s.id}
                        data-now={i === 0 || undefined}
                        data-paid={(i === 0 && paid) || undefined}
                      >
                        <span className="pay-stage-dot mono" aria-hidden="true">
                          {i === 0 && paid ? <LuCheck /> : i + 1}
                        </span>
                        <span className="pay-stage-name">
                          {s.label}
                          <span className="pay-stage-note">
                            {i === 0
                              ? paid
                                ? "Paid"
                                : bankSent
                                  ? "Transfer sent · we'll confirm it"
                                  : "Paying now"
                              : "Next · we'll email you a payment link when it's due"}
                          </span>
                        </span>
                        <span className="pay-stage-amt mono">{ghs(s.amount)}</span>
                      </li>
                    ))}
                  </ol>

                  <dl className="pay-totals">
                    <div>
                      <dt>Quote total</dt>
                      <dd className="mono">{ghs(SAMPLE.total)}</dd>
                    </div>
                    <div>
                      <dt>Paid so far</dt>
                      <dd className="mono" data-counting={paid || undefined}>
                        {ghs(Math.round(paidSoFar))}
                      </dd>
                    </div>
                    <div className="pay-totals-end">
                      <dt>{paid ? "Left to pay" : "Left after this payment"}</dt>
                      <dd className="mono">{ghs(after)}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </aside>

            {phase === "confirming" || paid ? (
              <section className="pay-panel pay-done" aria-labelledby={`${id}-done`}>
                <BillCard method={method} network={network} status={cardStatus} {...CARD_DATA} />
                {paid ? (
                  <div className="pay-swap">
                    <h2 id={`${id}-done`} className="sr-only">
                      What&rsquo;s next
                    </h2>
                    <div className="pay-done-actions">
                      <a className="rd-btn rd-btn-primary" href="#receipt">
                        View receipt
                      </a>
                      <Link className="rd-btn rd-btn-secondary" to="/new/quote-preview">
                        <LuArrowLeft aria-hidden="true" /> Back to the quote
                      </Link>
                    </div>
                    <button type="button" className="link pay-restart" onClick={restart}>
                      Preview only: start again
                    </button>
                  </div>
                ) : (
                  <div className="pay-swap" role="status">
                    <h2 id={`${id}-done`} className="pay-done-title" ref={checkRef} tabIndex={-1}>
                      Confirming your payment&hellip;
                    </h2>
                    <p className="pay-hint">
                      This usually takes a few seconds. For Mobile Money, approve the prompt on your
                      phone. Keep this page open.
                    </p>
                  </div>
                )}
              </section>
            ) : (
              <section className="pay-panel" aria-labelledby={`${id}-how`}>
                <fieldset className="pay-methods" disabled={bankSent}>
                  <legend id={`${id}-how`} className="pay-sub">
                    Choose how to pay
                  </legend>
                  <div className="bf-tiles pay-tiles">
                    {METHODS.map(({ id: m, label, sub, Icon }) => (
                      <label key={m} className="bf-tile pay-tile">
                        <input
                          type="radio"
                          name={`${id}-method`}
                          value={m}
                          checked={method === m}
                          onChange={() => {
                            chose.current = true;
                            setMethod(m);
                            setNote(null);
                            setPhase("idle");
                          }}
                        />
                        <Icon className="bf-tile-icon" aria-hidden="true" />
                        <span>{label}</span>
                        <span className="bf-tile-sub">{sub}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <BillCard method={method} network={network} status={cardStatus} {...CARD_DATA} />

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
                    <p className="pay-hint">Choose your network, then tap Pay.</p>
                  </fieldset>
                )}

                {method === "bank" ? (
                  <div className="pay-bank" ref={nextRef}>
                    <dl>
                      <div className="pay-bank-row">
                        <dt>Bank</dt>
                        <dd>{PAYMENT_CONFIG.bankName}</dd>
                      </div>
                      <div className="pay-bank-row">
                        <dt>Account name</dt>
                        <dd>{PAYMENT_CONFIG.bankAccountName}</dd>
                      </div>
                      <CopyRow label="Account number" value={PAYMENT_CONFIG.bankAccountNumber} />
                      <CopyRow label="Amount" value={ghs(STAGE.amount)} />
                      <CopyRow label="Reference" value={SAMPLE.invoiceNumber} />
                    </dl>
                    {bankSent ? (
                      <div className="pay-sent pay-swap" role="status">
                        <LuCircleCheck aria-hidden="true" />
                        <p>
                          We&rsquo;ve noted your transfer for{" "}
                          <strong className="mono">{SAMPLE.invoiceNumber}</strong>. Your receipt
                          comes by email once the money arrives.
                        </p>
                        <button type="button" className="link pay-restart" onClick={restart}>
                          Preview only: start again
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="pay-hint">
                          Use <strong className="mono">{SAMPLE.invoiceNumber}</strong> as the
                          reference. Once the money arrives we record it and email your receipt.
                          Send us a message after you pay so we can look out for it.
                        </p>
                        <div className="pay-bank-actions">
                          {/* New: not on the live page yet. It would email Illona. */}
                          <button
                            type="button"
                            className="rd-btn rd-btn-primary"
                            onClick={() => setBankSent(true)}
                          >
                            I&rsquo;ve sent the money
                          </button>
                          <a className="rd-btn rd-btn-secondary" href={`mailto:${PERSON.email}`}>
                            <LuMail aria-hidden="true" /> Email us
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="pay-go" ref={nextRef}>
                    {editingEmail ? (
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
                        {phase === "closed" && (
                          <>
                            {" "}
                            <button
                              type="button"
                              className="link pay-change"
                              onClick={() => confirm(false)}
                            >
                              I&rsquo;ve paid, check now
                            </button>
                          </>
                        )}
                      </p>
                    )}
                    <button
                      type="button"
                      ref={payRef}
                      className="rd-btn rd-btn-primary pay-btn"
                      aria-busy={phase === "opening" || undefined}
                      onClick={pay}
                    >
                      {phase === "opening" ? (
                        <>
                          <span className="pay-spin" aria-hidden="true" />
                          Opening the secure window&hellip;
                        </>
                      ) : (
                        `Pay ${ghs(STAGE.amount)}`
                      )}
                    </button>
                    <p className="pay-hint pay-safe">
                      <LuLock aria-hidden="true" />
                      Paystack handles your card and Mobile Money details. We never see them.
                    </p>
                  </div>
                )}

                <Link className="arrow-link pay-back" to="/new/quote-preview">
                  <LuArrowLeft aria-hidden="true" /> Back to the quote
                </Link>
              </section>
            )}
          </div>
        </main>

        {/* Stand-in for Paystack's own window, which the live page opens here. */}
        <dialog
          ref={dialogRef}
          className="pay-ps"
          aria-labelledby={`${id}-ps`}
          onClose={onDialogClose}
        >
          <form method="dialog">
            <p className="mono muted pay-ps-kicker">Preview only</p>
            <h2 id={`${id}-ps`} className="pay-ps-title">
              Paystack&rsquo;s secure window
            </h2>
            <p className="pay-hint">
              On the live page, Paystack opens here and takes the{" "}
              {method === "momo" ? "Mobile Money number" : "card details"}. Pick what the client
              does next.
            </p>
            <p className="pay-ps-amount">{ghs(STAGE.amount)}</p>
            <div className="pay-ps-actions">
              <button type="submit" value="paid" className="rd-btn rd-btn-primary">
                {method === "momo" ? "Approve on the phone" : "Pay with the card"}
              </button>
              <button type="submit" value="closed" className="rd-btn rd-btn-secondary">
                Close the window
              </button>
            </div>
          </form>
        </dialog>
      </div>
    </RdModeContext.Provider>
  );
}
