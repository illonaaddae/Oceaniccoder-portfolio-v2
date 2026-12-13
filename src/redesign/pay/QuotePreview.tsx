import { useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { LuCheck, LuChevronDown, LuMail, LuPrinter } from "react-icons/lu";
import { PERSON } from "../data";
import { RdModeContext, useRdTheme } from "../shared";
import { ThemeButton } from "../code/Header";
import "./pay.css";
import "./quote.css";

/*
 * Design preview of the client quote page (/q/:token) in the new look. Same
 * flow and sections as the live QuotePage: progress, status, the proposal,
 * what's included, how you pay, running costs, maintenance, what's not
 * included, what we need from you, next steps, notes, terms, the accept or
 * decline form, and optional extras. Sample data only: nothing is saved.
 * The summary sits on the receipt paper approved for the pay page.
 */

type Status = "sent" | "accepted" | "declined";

const SAMPLE = {
  quoteNumber: "Q-2026-0001",
  revision: 2,
  title: "Online store",
  clientName: "Kofi Mensah",
  clientCompany: "Sample Ltd",
  issued: "1 Dec 2026",
  validUntil: "31 Dec 2026",
  highlights: [
    "Shop with up to 200 products",
    "Card and Mobile Money checkout",
    "Live in about 6 weeks",
    "30 days of support after launch",
  ],
  overview:
    "Sample Ltd sells home goods in Accra and wants customers to order online and pay by card or Mobile Money. This quote covers a fast, mobile-first store you can run yourselves.",
  scope:
    "- Product catalogue with categories, search and filters\n- Cart and checkout with Paystack (card and Mobile Money)\n- Order emails for you and your customers\n- A simple admin to add products and update stock\n- Training session for your team",
  timeline:
    "Week 1–2: design and content.\nWeek 3–5: build and testing.\nWeek 6: launch and handover.",
  items: [
    {
      id: "design",
      description: "Design: home, product, cart and checkout pages",
      detail: "Mobile and desktop layouts\nTwo rounds of changes",
      qty: 1,
      unit: 2_500,
    },
    {
      id: "build",
      description: "Store build and Paystack checkout",
      detail: "Card and Mobile Money\nOrder emails\nStock tracking",
      qty: 1,
      unit: 6_000,
    },
    {
      id: "training",
      description: "Training session (2 hours)",
      detail: "",
      qty: 1,
      unit: 1_500,
    },
  ],
  discountLabel: "",
  discount: 0,
  total: 10_000,
  stages: [
    { id: "deposit", label: "Deposit", percent: 60, amount: 6_000 },
    { id: "balance", label: "Balance", percent: 40, amount: 4_000 },
  ],
  runningCosts: [
    { service: "Domain name", purpose: "samplestore.com.gh", cost: "Paid yearly to the registrar" },
    { service: "Hosting", purpose: "Keeps the store online", cost: "Paid monthly to the host" },
    { service: "Paystack", purpose: "Card and Mobile Money", cost: "A fee on each payment" },
  ],
  maintenance: {
    freeDays: 30,
    plans: [
      {
        id: "care",
        name: "Care",
        monthly: 400,
        yearly: 4_000,
        includes: "Updates and backups\nFixes within 2 working days",
      },
      {
        id: "growth",
        name: "Growth",
        monthly: 900,
        yearly: 9_000,
        includes: "Everything in Care\n4 hours of changes a month",
      },
    ],
  },
  exclusions: "- Product photography\n- Writing product descriptions\n- Paid advertising",
  needs: [
    { item: "Logo and brand colours", detail: "SVG or a large PNG", when: "Week 1" },
    { item: "Product list", detail: "Name, price, stock and a photo for each", when: "Week 2" },
    { item: "Paystack account", detail: "We help you set it up", when: "Week 3" },
  ],
  nextSteps: "Accept the quote below\nPay the deposit\nWe book a kick-off call",
  notes: "Prices are in Ghana cedis.",
  terms:
    "Work starts once the deposit is paid. The balance is due at launch. Changes outside the scope above are quoted separately.",
  optionalTitle: "Optional extras for later",
  optional: [
    { id: "blog", description: "Blog section", amount: 1_200 },
    { id: "loyalty", description: "Loyalty points", amount: 2_500 },
  ],
};

const ghs = (n: number) =>
  `GHS ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
const today = () =>
  new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Plain quote text: "-" lines become a list, other lines paragraphs. */
function Text({ text }: { text: string }) {
  const all = text.split("\n").filter((l) => l.trim());
  if (all.every((l) => /^[-•*]/.test(l.trim())))
    return (
      <ul className="qt-list">
        {lines(text).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    );
  return (
    <div className="qt-text">
      {all.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}

/** A numbered section of the proposal. */
function Section({
  id,
  n,
  title,
  aside,
  children,
}: {
  id: string;
  n: number;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="qt-sec" id={id} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="qt-h2">
        <span className="qt-num mono" aria-hidden="true">
          {String(n).padStart(2, "0")}
        </span>
        {title}
        {aside}
      </h2>
      {children}
    </section>
  );
}

function Fold({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="qt-fold">
      <summary>
        {summary}
        <LuChevronDown aria-hidden="true" />
      </summary>
      <div className="qt-fold-body">{children}</div>
    </details>
  );
}

export default function QuotePreview() {
  const { resolved, choose } = useRdTheme();
  const id = useId();
  const [status, setStatus] = useState<Status>("sent");
  const [acceptedOn, setAcceptedOn] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  // Paper is always light, and folded sections print open. beforeprint fires
  // for the Print button and for Ctrl/Cmd+P alike; afterprint puts it back.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let opened: ComponentRef<"details">[] = [];
    const before = () => {
      flushSync(() => setPrinting(true));
      // Browsers can fire beforeprint more than once per print; keep adding.
      const closed = [
        ...document.querySelectorAll<ComponentRef<"details">>(".qt details:not([open])"),
      ];
      closed.forEach((d) => (d.open = true));
      opened = opened.concat(closed);
    };
    const after = () => {
      opened.forEach((d) => (d.open = false));
      opened = [];
      setPrinting(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const mode = printing ? "light" : resolved;
  const goRef = useRef<ComponentRef<"div">>(null);
  const nextRef = useRef<ComponentRef<"a">>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Once answered, bring the summary and its next step into view (the stamp
  // lands as it arrives), then put focus on that step: Pay the deposit, or
  // Email us after a decline. The live region below says what happened.
  useEffect(() => {
    if (status === "sent") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    goRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    timer.current = window.setTimeout(
      () => nextRef.current?.focus({ preventScroll: true }),
      reduce ? 0 : 700,
    );
  }, [status]);

  const firstName = SAMPLE.clientName.split(" ")[0];
  const accepted = status === "accepted";
  const declined = status === "declined";
  const subtotal = SAMPLE.items.reduce((sum, i) => sum + i.qty * i.unit, 0);
  const deposit = SAMPLE.stages[0];

  const respond = (next: Status) => {
    setBusy(true);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      if (next === "accepted") setAcceptedOn(today());
      setStatus(next);
    }, 900);
  };
  const restart = () => {
    setStatus("sent");
    setName("");
    setAgree(false);
    setDeclining(false);
    setReason("");
    window.scrollTo({ top: 0 });
  };

  const steps = [
    { key: "review", label: "Review", done: true },
    { key: "accept", label: "Accept", done: accepted },
    ...SAMPLE.stages.map((s) => ({ key: s.id, label: s.label, done: false })),
  ];
  const current = steps.findIndex((s) => !s.done);

  let n = 0;
  const num = () => ++n;

  return (
    <RdModeContext.Provider value={mode}>
      <div className="rd code pay qt" data-niche="code" data-mode={mode}>
        <Helmet>
          <title>{`${SAMPLE.title} · ${SAMPLE.quoteNumber}`}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>

        <header className="c-head">
          <div className="c-head-row">
            <span className="c-head-name">
              <span className="c-head-mark" aria-hidden="true" />
              Illona Addae
            </span>
            <div className="c-head-end">
              <a className="pay-head-mail" href={`mailto:${PERSON.email}`}>
                {PERSON.email}
              </a>
              <ThemeButton resolved={resolved} choose={choose} />
            </div>
          </div>
        </header>

        <main id="rd-main" tabIndex={-1} className="wrap pay-page">
          <div className="pay-intro qt-intro">
            <p className="mono muted pay-kicker">
              Quote {SAMPLE.quoteNumber}
              {SAMPLE.revision > 1 ? ` · revision ${SAMPLE.revision}` : ""}
            </p>
            <h1 className="pay-h1">{SAMPLE.title}</h1>
            <p className="pay-lede">
              Prepared for {SAMPLE.clientName}, {SAMPLE.clientCompany}. Have a read, then accept it
              at the end when you&rsquo;re ready.
            </p>
          </div>

          {!declined && (
            <nav aria-label="Progress" className="qt-steps">
              <ol>
                {steps.map((s, i) => (
                  <li
                    key={s.key}
                    data-done={s.done || undefined}
                    aria-current={i === current ? "step" : undefined}
                  >
                    <span className="qt-step-dot mono" aria-hidden="true">
                      {s.done ? <LuCheck /> : i + 1}
                    </span>
                    {s.label}
                    {s.done && <span className="sr-only"> (done)</span>}
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {/* Always present, so the answer is announced when it changes. */}
          <p role="status" className="sr-only">
            {accepted
              ? `Quote accepted. Thank you, ${firstName}. Your deposit of ${ghs(deposit.amount)} is ready to pay.`
              : declined
                ? "You declined this quote."
                : ""}
          </p>

          <div className="qt-grid">
            {/* The summary on receipt paper: the total, the dates, the payment
                plan, and the one thing to do next. */}
            <aside className="qt-rail" aria-labelledby={`${id}-sum`}>
              <div className="pay-bill" data-state={status === "sent" ? undefined : status}>
                <div className="pay-feed">
                  <div className="pay-paper">
                    <h2 id={`${id}-sum`} className="pay-bill-label">
                      Quote total
                    </h2>
                    <p className="pay-bill-amount">{ghs(SAMPLE.total)}</p>
                    <p className="pay-bill-of">
                      {SAMPLE.items.length} items · paid in {SAMPLE.stages.length} stages
                    </p>
                    <dl className="pay-facts">
                      <div>
                        <dt>Issued</dt>
                        <dd>{SAMPLE.issued}</dd>
                      </div>
                      <div>
                        <dt>Valid until</dt>
                        <dd>{SAMPLE.validUntil}</dd>
                      </div>
                    </dl>
                    <dl className="pay-totals">
                      {SAMPLE.stages.map((s) => (
                        <div key={s.id}>
                          <dt>
                            {s.label} · {s.percent}%
                          </dt>
                          <dd className="mono">{ghs(s.amount)}</dd>
                        </div>
                      ))}
                    </dl>
                    {/* Answered: signed off at the foot of the receipt, stamped over the signature. */}
                    {status !== "sent" && (
                      <div className="qt-signed" data-state={status}>
                        <span className="qt-signed-label">
                          {accepted ? "Accepted by" : "Declined by"}
                        </span>
                        <span className="qt-signed-name">{SAMPLE.clientName}</span>
                        <span className="qt-signed-date mono">{acceptedOn || today()}</span>
                        <span className="pay-stamp" aria-hidden="true">
                          {accepted ? "Accepted" : "Declined"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="qt-rail-go" ref={goRef}>
                {accepted ? (
                  <>
                    <p className="qt-rail-next pay-swap">
                      Thank you, {firstName}. Your deposit is ready to pay:{" "}
                      <strong className="mono">{ghs(deposit.amount)}</strong>
                    </p>
                    <Link
                      ref={nextRef}
                      className="rd-btn rd-btn-primary qt-nudge"
                      to="/new/pay-preview"
                    >
                      Pay the deposit <span aria-hidden="true">→</span>
                    </Link>
                  </>
                ) : declined ? (
                  <>
                    <p className="qt-rail-next pay-swap">
                      If that was a mistake, email us and we&rsquo;ll reopen it.
                    </p>
                    <a
                      ref={nextRef}
                      className="rd-btn rd-btn-secondary"
                      href={`mailto:${PERSON.email}?subject=${encodeURIComponent(`Quote ${SAMPLE.quoteNumber}`)}`}
                    >
                      <LuMail aria-hidden="true" /> Email us
                    </a>
                  </>
                ) : (
                  <a className="rd-btn rd-btn-primary" href="#decision">
                    Review and accept
                  </a>
                )}
                <button
                  type="button"
                  className="rd-btn rd-btn-secondary"
                  onClick={() => window.print()}
                >
                  <LuPrinter aria-hidden="true" /> Print or save PDF
                </button>
                {status !== "sent" && (
                  <button type="button" className="link pay-restart" onClick={restart}>
                    Preview only: start again
                  </button>
                )}
              </div>
            </aside>

            <div className="qt-doc">
              <ul className="qt-glance" aria-label="At a glance">
                {SAMPLE.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>

              <Section id="overview" n={num()} title="Overview">
                <Text text={SAMPLE.overview} />
              </Section>
              <Section id="scope" n={num()} title="Scope and deliverables">
                <Text text={SAMPLE.scope} />
              </Section>
              <Section id="timeline" n={num()} title="Timeline">
                <Text text={SAMPLE.timeline} />
              </Section>

              <Section id="included" n={num()} title="What’s included">
                <table className="qt-items">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col" className="qt-wide">
                        Qty
                      </th>
                      <th scope="col" className="qt-wide">
                        Unit price
                      </th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SAMPLE.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          {item.description}
                          <span className="qt-narrow mono">
                            {item.qty} × {ghs(item.unit)}
                          </span>
                          {item.detail && (
                            <Fold summary="What it includes">
                              <ul className="qt-list">
                                {lines(item.detail).map((l) => (
                                  <li key={l}>{l}</li>
                                ))}
                              </ul>
                            </Fold>
                          )}
                        </td>
                        <td className="qt-wide mono">{item.qty}</td>
                        <td className="qt-wide mono">{ghs(item.unit)}</td>
                        <td className="mono">{ghs(item.qty * item.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <dl className="pay-totals qt-totals">
                  <div>
                    <dt>{SAMPLE.discount > 0 ? "Standard value" : "Subtotal"}</dt>
                    <dd className="mono">{ghs(subtotal)}</dd>
                  </div>
                  {SAMPLE.discount > 0 && (
                    <div>
                      <dt>{SAMPLE.discountLabel || "Discount"}</dt>
                      <dd className="mono">−{ghs(SAMPLE.discount)}</dd>
                    </div>
                  )}
                  <div className="pay-totals-end">
                    <dt>Total</dt>
                    <dd className="mono">{ghs(SAMPLE.total)}</dd>
                  </div>
                </dl>
              </Section>

              <Section id="pay" n={num()} title="How you pay">
                <ol className="qt-stages">
                  {SAMPLE.stages.map((s, i) => {
                    const state = i === 0 && accepted ? "due" : "later";
                    return (
                      <li key={s.id} data-state={state}>
                        <span className="pay-stage-dot mono" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div className="qt-stage-text">
                          <p className="qt-stage-name">
                            {s.label} <span className="muted">· {s.percent}%</span>
                            <span className="qt-tag mono" data-state={state}>
                              {state === "due" ? "Due" : "Later"}
                            </span>
                          </p>
                          <p className="qt-stage-when">
                            {i === 0
                              ? "Due when you accept"
                              : "Requested when this stage is reached"}
                          </p>
                        </div>
                        <span className="qt-stage-amt mono">{ghs(s.amount)}</span>
                        {state === "due" && (
                          <div className="qt-stage-go">
                            <Link className="rd-btn rd-btn-primary" to="/new/pay-preview">
                              Pay now
                            </Link>
                            <a className="rd-btn rd-btn-secondary" href="#pay">
                              Invoice
                            </a>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <p className="qt-small mono">
                  Paid {ghs(0)} · Balance {ghs(SAMPLE.total)}
                </p>
              </Section>

              <Section id="running" n={num()} title="Running costs">
                <p className="qt-small">
                  You pay these directly to each provider, from the start of the project. They are
                  separate from this quote and not part of the price above.
                </p>
                <ul className="qt-rows">
                  {SAMPLE.runningCosts.map((r) => (
                    <li key={r.service}>
                      <span>
                        <strong>{r.service}</strong>
                        <span className="muted">{r.purpose}</span>
                      </span>
                      <span>{r.cost}</span>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section id="maintenance" n={num()} title="Maintenance and support">
                <p className="qt-small">
                  The first {SAMPLE.maintenance.freeDays} days after launch are included free. After
                  that, a plan keeps the platform safe and up to date.
                </p>
                <ul className="qt-plans">
                  {SAMPLE.maintenance.plans.map((p) => (
                    <li key={p.id}>
                      <h3>{p.name}</h3>
                      <p className="qt-plan-price">
                        <strong className="mono">{ghs(p.monthly)}</strong>{" "}
                        <span aria-hidden="true">/ </span>
                        <span className="sr-only">per </span>month
                      </p>
                      <p className="muted">
                        or {ghs(p.yearly)} <span aria-hidden="true">/ </span>
                        <span className="sr-only">per </span>year
                      </p>
                      <ul className="qt-list">
                        {lines(p.includes).map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
                <p className="qt-small">
                  Optional, and not part of the total above. You can start a plan after launch.
                </p>
              </Section>

              <Section id="excluded" n={num()} title="Not included">
                <Text text={SAMPLE.exclusions} />
              </Section>

              <Section
                id="needs"
                n={num()}
                title="What I’ll need from you"
                aside={<span className="qt-count mono">{SAMPLE.needs.length} items</span>}
              >
                <table className="qt-needs">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Details</th>
                      <th scope="col">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SAMPLE.needs.map((r) => (
                      <tr key={r.item}>
                        <td>{r.item}</td>
                        <td>{r.detail}</td>
                        <td>
                          <span className="qt-tag mono">{r.when}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>

              <Section id="next" n={num()} title="Next steps">
                <ol className="qt-list qt-list-num">
                  {lines(SAMPLE.nextSteps).map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ol>
              </Section>

              <Section id="terms" n={num()} title="Notes and terms">
                <Text text={SAMPLE.notes} />
                <Text text={SAMPLE.terms} />
              </Section>

              {status === "sent" && (
                <section className="qt-decide" id="decision" aria-labelledby={`${id}-decide`}>
                  <h2 id={`${id}-decide`} className="qt-decide-title">
                    Your decision
                  </h2>
                  {!declining ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        respond("accepted");
                      }}
                    >
                      <div className="hl-field">
                        <label htmlFor={`${id}-name`} className="hl-label">
                          Type your full name to accept
                        </label>
                        <input
                          id={`${id}-name`}
                          className="hl-input bf-input"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          autoComplete="name"
                          placeholder={SAMPLE.clientName}
                        />
                      </div>
                      <label className="bf-consent qt-agree" htmlFor={`${id}-agree`}>
                        <input
                          id={`${id}-agree`}
                          type="checkbox"
                          checked={agree}
                          onChange={(e) => setAgree(e.target.checked)}
                        />
                        <span>I agree to the scope, payment plan and terms in this quote.</span>
                      </label>
                      {/* The signature line fills in as they type. */}
                      <p className="qt-sign" aria-hidden="true">
                        <span className="qt-sign-name">{name.trim() || " "}</span>
                        <span className="qt-sign-line mono">Signed · {today()}</span>
                      </p>
                      <button
                        type="submit"
                        className="rd-btn rd-btn-primary qt-accept"
                        disabled={busy || name.trim().length < 3 || !agree}
                        aria-busy={busy || undefined}
                      >
                        {busy ? "Accepting…" : "Accept quote"}
                      </button>
                      <div className="qt-not-yet">
                        <span className="muted">Not ready yet?</span>
                        <a
                          className="link"
                          href={`mailto:${PERSON.email}?subject=${encodeURIComponent(`Question about ${SAMPLE.quoteNumber}`)}`}
                        >
                          Ask a question
                        </a>
                        <button
                          type="button"
                          className="link qt-decline"
                          onClick={() => setDeclining(true)}
                        >
                          Decline
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        respond("declined");
                      }}
                    >
                      <div className="hl-field">
                        <label htmlFor={`${id}-reason`} className="hl-label">
                          Anything we should know? (optional)
                        </label>
                        <textarea
                          id={`${id}-reason`}
                          className="hl-input bf-input"
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          maxLength={500}
                          rows={3}
                        />
                      </div>
                      <div className="pay-done-actions qt-decline-go">
                        <button
                          type="submit"
                          className="rd-btn rd-btn-secondary"
                          disabled={busy}
                          aria-busy={busy || undefined}
                        >
                          {busy ? "Sending…" : "Decline quote"}
                        </button>
                        <button
                          type="button"
                          className="link pay-restart"
                          onClick={() => setDeclining(false)}
                        >
                          Back
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}

              <details className="qt-extras">
                <summary>
                  <span>
                    {SAMPLE.optionalTitle} <span className="muted">· Not in this quote</span>
                  </span>
                  <LuChevronDown aria-hidden="true" />
                </summary>
                <p className="qt-small">
                  Not included in the {ghs(SAMPLE.total)} above, and not part of these payments. Ask
                  for a separate quote when you&rsquo;re ready.
                </p>
                <ul className="qt-rows">
                  {SAMPLE.optional.map((o) => (
                    <li key={o.id}>
                      <span>{o.description}</span>
                      <span className="mono">{ghs(o.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="qt-extras-total">
                  <span>Indicative total</span>
                  <span className="mono">
                    {ghs(SAMPLE.optional.reduce((sum, o) => sum + o.amount, 0))}
                  </span>
                </p>
              </details>
            </div>
          </div>
        </main>
      </div>
    </RdModeContext.Provider>
  );
}
