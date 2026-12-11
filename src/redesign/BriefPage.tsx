/* global HTMLHeadingElement */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import {
  LuAppWindow,
  LuArrowLeft,
  LuArrowRight,
  LuCheck,
  LuCircleAlert,
  LuGlobe,
  LuLayoutDashboard,
  LuLoaderCircle,
  LuMegaphone,
  LuServer,
  LuShoppingBag,
  LuSmartphone,
  LuSparkles,
} from "react-icons/lu";
import { Link, useSearchParams } from "react-router-dom";
import { useTurnstile } from "@/hooks/useTurnstile";
import TurnstileSlot from "../components/TurnstileSlot";
import { createInquiry } from "../services/api/inquiries";
import { clearDraft, loadDraft, saveDraft } from "../utils/formDraft";
import { PERSON } from "./data";
import { sendErrorDetail } from "./sendError";
import {
  INITIAL_BRIEF,
  MIN_DESCRIPTION,
  buildInquiry,
  featuresFor,
  resolvedType,
  splitBudget,
  validateBrief,
  type BriefErrors,
  type BriefField,
  type BriefForm,
} from "./brief/briefModel";
import {
  BUDGET_RANGES,
  CONTACT_METHODS,
  DOMAIN_EXTENSIONS,
  PROJECT_TYPES,
  TIMELINES,
} from "./brief/options";

// Bump when the saved shape changes, so an old draft is dropped, not restored.
const DRAFT_KEY = "brief-draft";
const DRAFT_VERSION = 2;
// The spam check starts on the last screen, so a quick Send waits this long for it.
const CHECK_WAIT_MS = 15_000;

type StepId = "type" | "idea" | "features" | "extras" | "when" | "budget" | "you" | "send";

const STEPS: {
  id: StepId;
  question: string;
  hint: string;
  fields: BriefField[];
  optional?: boolean;
}[] = [
  {
    id: "type",
    question: "What are we building?",
    hint: "Pick the closest fit.",
    fields: ["projectType", "otherProjectType"],
  },
  {
    id: "idea",
    question: "Tell me about it.",
    hint: "What it is, who it's for, and anything it must do.",
    fields: ["description"],
  },
  {
    id: "features",
    question: "What should it do?",
    hint: "Tap everything that applies. Not sure yet? Skip this.",
    fields: [],
    optional: true,
  },
  {
    id: "extras",
    question: "What do you have already?",
    hint: "So I know what to set up for you.",
    fields: ["domainExtension"],
    optional: true,
  },
  {
    id: "when",
    question: "When do you need it?",
    hint: "A rough idea is fine.",
    fields: [],
    optional: true,
  },
  {
    id: "budget",
    question: "Roughly what's the budget?",
    hint: "A range helps me suggest the right scope.",
    fields: [],
    optional: true,
  },
  {
    id: "you",
    question: "Where should I reply?",
    hint: `I reply ${PERSON.replyTime}.`,
    fields: ["name", "email", "phone"],
  },
  {
    id: "send",
    question: "Here's your brief.",
    hint: "Tap any answer to change it, then send.",
    fields: ["consent"],
  },
];

const TYPE_ICONS: Record<string, typeof LuGlobe> = {
  "Portfolio Website": LuGlobe,
  "E-Commerce Store": LuShoppingBag,
  "Web Application": LuAppWindow,
  "Mobile App": LuSmartphone,
  "Landing Page": LuMegaphone,
  "Dashboard / Admin Panel": LuLayoutDashboard,
  "API / Backend": LuServer,
  Other: LuSparkles,
};

const pad = (n: number) => String(n).padStart(2, "0");
const article = (type: string) => (/^[aeiou]/i.test(type) ? "an" : "a");
const dash = (s: string) => s.replace(/(\d)-(\d)/g, "$1–$2");

type Status = "idle" | "sending" | "sent" | "error";

/**
 * Project brief, the redesign of the live /inquiry form. One question per
 * screen (Dribbble's "Start a project brief"), one tap for most answers with
 * an automatic move on, and a last screen that reads the brief back as a short
 * letter with an Edit beside each line. Sends the same row as the live form.
 */
export default function BriefPage({ niche = "code" }: { niche?: string }) {
  const base = `/new/${niche}`;
  const [params] = useSearchParams();
  const service = params.get("service");
  const id = useId();

  const restored = useRef(
    loadDraft(DRAFT_KEY, DRAFT_VERSION, Date.now()) as {
      form?: Partial<BriefForm>;
      step?: number;
    } | null,
  ).current;
  const [form, setForm] = useState<BriefForm>(() => ({
    ...INITIAL_BRIEF,
    notes: service ? `Interested in the "${service}" package.` : "",
    ...(restored?.form ?? {}),
  }));
  const [step, setStep] = useState(() =>
    Math.min(Math.max(restored?.step ?? 0, 0), STEPS.length - 1),
  );
  const [wasRestored, setWasRestored] = useState(Boolean(restored?.form));
  // Consent is never restored: the visitor ticks it themselves each time.
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<BriefErrors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [failure, setFailure] = useState("");
  const [sentName, setSentName] = useState("");
  const turnstile = useTurnstile();
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const advanceTimer = useRef<number | undefined>(undefined);
  // Set while Send waits for the spam check token.
  const waitingForCheck = useRef(false);
  const checkTimer = useRef<number | undefined>(undefined);
  const errorsAfterMove = useRef(false);
  const banner = useRef<HTMLDivElement>(null);
  // Set when an answer in the letter was tapped: Continue then returns there.
  const [reviewing, setReviewing] = useState(false);
  const SEND = STEPS.length - 1;

  const current = STEPS[step];
  const sending = status === "sending";

  useEffect(() => {
    if (status === "sent") return;
    saveDraft(DRAFT_KEY, DRAFT_VERSION, { form, step }, Date.now());
  }, [form, step, status]);

  // A new question takes focus, so screen readers hear it and Tab starts there.
  // Only a new step or the sent screen moves focus: sending or failing must not.
  const done = status === "sent";
  useEffect(() => {
    if (!moved.current) return;
    if (errorsAfterMove.current) {
      // Send found a skipped answer on an earlier step: land on that field.
      errorsAfterMove.current = false;
      focusFirst(errors, step);
      return;
    }
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, done]);

  // A failed send moves focus to the message, so it's heard and seen.
  useEffect(() => {
    if (status === "error") banner.current?.focus();
  }, [status]);

  useEffect(
    () => () => {
      window.clearTimeout(advanceTimer.current);
      window.clearTimeout(checkTimer.current);
    },
    [],
  );

  // Send was pressed before the spam check finished: send once it does.
  useEffect(() => {
    if (!waitingForCheck.current) return;
    if (turnstile.token) {
      stopWaiting();
      void deliver(turnstile.token);
    } else if (turnstile.error) {
      stopWaiting();
      failCheck();
    }
    // Runs only when the check's result changes; deliver reads this render's form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnstile.token, turnstile.error]);

  const fid = (f: BriefField) => `${id}-${f}`;
  const eid = (f: BriefField) => `${id}-${f}-error`;

  function go(to: number) {
    window.clearTimeout(advanceTimer.current);
    moved.current = true;
    setErrors({});
    setStep(Math.min(Math.max(to, 0), STEPS.length - 1));
  }

  function set<K extends keyof BriefForm>(key: K, value: BriefForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key as BriefField]) setErrors((e) => ({ ...e, [key]: undefined }));
    if (status === "error") setStatus("idle");
  }

  // Reads the latest list, so quick taps in a row all count.
  function toggleFeature(f: string) {
    setForm((prev) => ({
      ...prev,
      features: prev.features.includes(f)
        ? prev.features.filter((x) => x !== f)
        : [...prev.features, f],
    }));
  }

  /** One-tap answers: show the choice for a beat, then move on. */
  function pickAndGo<K extends keyof BriefForm>(key: K, value: BriefForm[K]) {
    set(key, value);
    window.clearTimeout(advanceTimer.current);
    advanceTimer.current = window.setTimeout(() => go(reviewing ? SEND : step + 1), 260);
  }

  function stepErrors(s: number, f: BriefForm = form): BriefErrors {
    const all = validateBrief(f, consent);
    const out: BriefErrors = {};
    for (const field of STEPS[s].fields) if (all[field]) out[field] = all[field];
    return out;
  }

  function focusFirst(found: BriefErrors, s: number) {
    const first = STEPS[s].fields.find((f) => found[f]);
    if (first) document.getElementById(fid(first))?.focus();
  }

  function next(e?: FormEvent) {
    e?.preventDefault();
    if (sending) return;
    const found = stepErrors(step);
    if (Object.keys(found).length) {
      setErrors(found);
      focusFirst(found, step);
      return;
    }
    if (current.id === "send") void send();
    else go(reviewing ? SEND : step + 1);
  }

  async function send() {
    if (sending) return;
    // Every step's rules again, in case a draft skipped one.
    const all = validateBrief(form, consent);
    const firstBad = STEPS.findIndex((s) => s.fields.some((f) => all[f]));
    if (firstBad !== -1) {
      const found = stepErrors(firstBad);
      if (firstBad !== step) {
        errorsAfterMove.current = true;
        go(firstBad);
      } else {
        focusFirst(found, firstBad);
      }
      setErrors(found);
      return;
    }
    if (!turnstile.token) {
      if (turnstile.error) return failCheck();
      waitingForCheck.current = true;
      setStatus("sending");
      setFailure("");
      window.clearTimeout(checkTimer.current);
      checkTimer.current = window.setTimeout(() => {
        if (!waitingForCheck.current) return;
        stopWaiting();
        setFailure("The spam check didn't finish in time.");
        setStatus("error");
      }, CHECK_WAIT_MS);
      return;
    }
    await deliver(turnstile.token);
  }

  function stopWaiting() {
    waitingForCheck.current = false;
    window.clearTimeout(checkTimer.current);
  }

  // The banner carries the spam check's error, so the widget's own copy is hidden.
  function failCheck() {
    setFailure(turnstile.error ?? "");
    setStatus("error");
  }

  async function deliver(token: string) {
    setStatus("sending");
    setFailure("");
    try {
      await createInquiry(buildInquiry(form), token);
      clearDraft(DRAFT_KEY);
      setSentName(form.name.trim().split(/\s+/)[0]);
      moved.current = true;
      setStatus("sent");
    } catch (err) {
      // Keep the cause visible: a silent catch once hid weeks of lost briefs.
      console.error("Brief submission failed:", err);
      setFailure(sendErrorDetail(err));
      setStatus("error");
      if (turnstile.token) turnstile.reset(); // tokens are single-use
    }
  }

  function startOver() {
    clearDraft(DRAFT_KEY);
    setForm(INITIAL_BRIEF);
    setWasRestored(false);
    go(0);
  }

  if (status === "sent") {
    return (
      <section className="wrap bf-page" aria-labelledby={`${id}-q`}>
        <Helmet>
          <title>{`Brief sent · ${PERSON.name}`}</title>
        </Helmet>
        <div className="bf-stage">
          <h1 id={`${id}-q`} ref={heading} tabIndex={-1} className="bf-q">
            Sent. Thanks, {sentName}.
          </h1>
          <p className="bf-hint">
            I&rsquo;ll read it properly and reply {PERSON.replyTime} with availability and next
            steps.
          </p>
          <div className="bf-done-links">
            <Link to={base} className="rd-btn rd-btn-secondary">
              Back to home
            </Link>
            <Link to={`${base}/projects`} className="arrow-link">
              See my projects <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isLast = current.id === "send";
  const features = featuresFor(form.projectType);
  const descLength = form.description.trim().length;
  // Steps that move on by themselves only need Continue when already answered.
  const autoStep =
    (current.id === "type" && form.projectType !== "Other") ||
    current.id === "when" ||
    current.id === "budget";

  return (
    <section className="wrap bf-page" aria-labelledby={`${id}-q`}>
      <Helmet>
        <title>{`Start a project · ${PERSON.name}`}</title>
        <meta
          name="description"
          content="Tell me about the project you want built and get a reply within 24 hours."
        />
      </Helmet>

      <div className="bf-stage">
        <div className="bf-top">
          <div className="bf-top-row">
            {step > 0 ? (
              <button
                type="button"
                className="bf-back"
                onClick={() => {
                  setReviewing(false);
                  go(step - 1);
                }}
              >
                <LuArrowLeft aria-hidden="true" />
                Back
              </button>
            ) : (
              <span className="bf-top-label">Start a project</span>
            )}
            <span className="bf-count mono">
              <span className="sr-only" id={`${id}-count`}>
                {`Step ${step + 1} of ${STEPS.length}`}
              </span>
              <span aria-hidden="true">
                {pad(step + 1)} / {pad(STEPS.length)}
              </span>
            </span>
          </div>
          <div className="bf-progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${(step + 1) / STEPS.length})` }} />
          </div>
        </div>

        {wasRestored && step === 0 && (
          <p className="bf-restored" role="status">
            Picked up where you left off.{" "}
            <button type="button" className="bf-text-btn" onClick={startOver}>
              Start over
            </button>
          </p>
        )}

        {/* Outside the form, which remounts per step, so the region is always there. */}
        <p className="sr-only" role="status" aria-live="polite">
          {sending ? "Sending your brief…" : ""}
        </p>

        <form key={current.id} className="bf-step" onSubmit={next} noValidate>
          <h1
            id={`${id}-q`}
            ref={heading}
            tabIndex={-1}
            className="bf-q"
            aria-describedby={`${id}-count`}
          >
            {current.question}
          </h1>
          <p className="bf-hint" id={`${id}-hint`}>
            {current.hint}
            {autoStep && (
              <span className="sr-only"> Choosing an answer moves you to the next question.</span>
            )}
          </p>

          <div className="bf-body">
            {current.id === "type" && (
              <>
                <div
                  className="bf-tiles bf-tiles-type"
                  role="group"
                  aria-labelledby={`${id}-q`}
                  aria-describedby={`${id}-hint${errors.projectType ? ` ${eid("projectType")}` : ""}`}
                >
                  {PROJECT_TYPES.map((t, i) => {
                    const Icon = TYPE_ICONS[t];
                    return (
                      <Tile
                        key={t}
                        id={i === 0 ? fid("projectType") : undefined}
                        selected={form.projectType === t}
                        onClick={() =>
                          t === "Other" ? set("projectType", t) : pickAndGo("projectType", t)
                        }
                      >
                        <Icon className="bf-tile-icon" aria-hidden="true" />
                        <span>{t}</span>
                      </Tile>
                    );
                  })}
                </div>
                <FieldError id={eid("projectType")} text={errors.projectType} />
                {form.projectType === "Other" && (
                  <div className="hl-field bf-other">
                    <label htmlFor={fid("otherProjectType")} className="hl-label">
                      What kind of project is it?
                    </label>
                    <input
                      id={fid("otherProjectType")}
                      className="hl-input bf-input"
                      value={form.otherProjectType}
                      maxLength={80}
                      autoComplete="off"
                      onChange={(e) => set("otherProjectType", e.target.value)}
                      aria-invalid={errors.otherProjectType ? true : undefined}
                      aria-describedby={
                        errors.otherProjectType ? eid("otherProjectType") : undefined
                      }
                      placeholder="For example, a booking system"
                    />
                    <FieldError id={eid("otherProjectType")} text={errors.otherProjectType} />
                  </div>
                )}
              </>
            )}

            {current.id === "idea" && (
              <div className="hl-field">
                {/* The question above is the visible label, so voice control can name it. */}
                <textarea
                  id={fid("description")}
                  aria-labelledby={`${id}-q`}
                  className="hl-input hl-textarea bf-idea"
                  rows={7}
                  maxLength={4000}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  aria-invalid={errors.description ? true : undefined}
                  aria-describedby={`${id}-hint ${id}-desc-count${
                    errors.description ? ` ${eid("description")}` : ""
                  }`}
                  placeholder={`I need ${article(resolvedType(form) || "x")} ${
                    resolvedType(form).toLowerCase() || "website"
                  } for…`}
                />
                <p id={`${id}-desc-count`} className="bf-meter mono">
                  {descLength < MIN_DESCRIPTION
                    ? `${descLength} / ${MIN_DESCRIPTION} characters to go`
                    : `${descLength} characters`}
                </p>
                <FieldError id={eid("description")} text={errors.description} />
              </div>
            )}

            {current.id === "features" && (
              <div className="bf-tiles bf-tiles-multi" role="group" aria-labelledby={`${id}-q`}>
                {features.map((f) => {
                  const on = form.features.includes(f);
                  return (
                    <Tile key={f} selected={on} multi onClick={() => toggleFeature(f)}>
                      <span className="bf-tick" aria-hidden="true">
                        {on && <LuCheck />}
                      </span>
                      <span>{f}</span>
                    </Tile>
                  );
                })}
              </div>
            )}

            {current.id === "extras" && (
              <div className="bf-extras">
                <Pair
                  label="A logo or brand assets"
                  value={form.hasLogo}
                  yes="I have one"
                  no="I need one"
                  onChange={(v) => set("hasLogo", v)}
                />
                <Pair
                  label="A domain name"
                  value={form.needsDomain === null ? null : !form.needsDomain}
                  yes="I have one"
                  no="Register one for me"
                  onChange={(v) => set("needsDomain", !v)}
                />
                {form.needsDomain === true && (
                  <div className="bf-ext">
                    <p className="bf-pair-label" id={`${id}-ext`}>
                      Which ending?{" "}
                      <span className="bf-muted">Namecheap price, billed yearly.</span>
                    </p>
                    <div
                      className="bf-tiles bf-tiles-ext"
                      role="group"
                      aria-labelledby={`${id}-ext`}
                      aria-describedby={errors.domainExtension ? eid("domainExtension") : undefined}
                    >
                      {DOMAIN_EXTENSIONS.map(({ ext, price }, i) => (
                        <Tile
                          key={ext}
                          id={i === 0 ? fid("domainExtension") : undefined}
                          selected={form.domainExtension === ext}
                          onClick={() => set("domainExtension", ext)}
                        >
                          <span className="mono">{ext}</span>
                          <span className="bf-tile-sub">{price}</span>
                        </Tile>
                      ))}
                    </div>
                    <FieldError id={eid("domainExtension")} text={errors.domainExtension} />
                  </div>
                )}
                <Pair
                  label="Web hosting"
                  value={form.needsHosting === null ? null : !form.needsHosting}
                  yes="I'll handle it"
                  no="Set it up for me"
                  onChange={(v) => set("needsHosting", !v)}
                />
              </div>
            )}

            {current.id === "when" && (
              <div
                className="bf-tiles bf-tiles-list"
                role="group"
                aria-labelledby={`${id}-q`}
                aria-describedby={`${id}-hint`}
              >
                {TIMELINES.map((t) => (
                  <Tile
                    key={t}
                    selected={form.timeline === t}
                    onClick={() => pickAndGo("timeline", t)}
                  >
                    <span>{dash(t)}</span>
                  </Tile>
                ))}
              </div>
            )}

            {current.id === "budget" && (
              <div
                className="bf-tiles bf-tiles-list"
                role="group"
                aria-labelledby={`${id}-q`}
                aria-describedby={`${id}-hint`}
              >
                {BUDGET_RANGES.map((b) => {
                  const { main, hint } = splitBudget(b);
                  return (
                    <Tile
                      key={b}
                      selected={form.budgetRange === b}
                      onClick={() => pickAndGo("budgetRange", b)}
                    >
                      <span>{main}</span>
                      {hint && <span className="bf-tile-sub">{hint}</span>}
                    </Tile>
                  );
                })}
              </div>
            )}

            {current.id === "you" && (
              <div className="bf-you">
                <TextField
                  id={fid("name")}
                  errorId={eid("name")}
                  label="Your name"
                  autoComplete="name"
                  value={form.name}
                  error={errors.name}
                  onChange={(v) => set("name", v)}
                />
                <TextField
                  id={fid("email")}
                  errorId={eid("email")}
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  error={errors.email}
                  onChange={(v) => set("email", v)}
                  placeholder="you@company.com"
                />
                <div className="bf-reach">
                  <p className="bf-pair-label" id={`${id}-reach`}>
                    Best way to reach you
                  </p>
                  <div className="bf-seg" role="group" aria-labelledby={`${id}-reach`}>
                    {CONTACT_METHODS.map((m) => (
                      <Tile
                        key={m}
                        selected={form.preferredContact === m}
                        onClick={() => set("preferredContact", m)}
                      >
                        <span>{m}</span>
                      </Tile>
                    ))}
                  </div>
                </div>
                {form.preferredContact !== "Email" && (
                  <TextField
                    id={fid("phone")}
                    errorId={eid("phone")}
                    label={`${form.preferredContact} number`}
                    type="tel"
                    autoComplete="tel"
                    value={form.phone}
                    error={errors.phone}
                    onChange={(v) => set("phone", v)}
                    placeholder="+233 XX XXX XXXX"
                  />
                )}
                <div className="hl-field">
                  <div className="hl-label-row">
                    <label htmlFor={`${id}-notes`} className="hl-label">
                      Anything else?
                    </label>
                    <span className="hl-hint">Optional</span>
                  </div>
                  <textarea
                    id={`${id}-notes`}
                    className="hl-input hl-textarea bf-notes"
                    rows={3}
                    maxLength={2000}
                    value={form.notes}
                    onChange={(e) => set("notes", e.target.value)}
                    placeholder="Reference sites, an existing codebase, a deadline…"
                  />
                </div>
              </div>
            )}

            {current.id === "send" && (
              <>
                <Letter
                  form={form}
                  onEdit={(to) => {
                    setReviewing(true);
                    go(to);
                  }}
                />
                <label className="bf-consent" htmlFor={fid("consent")}>
                  <input
                    id={fid("consent")}
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      if (e.target.checked) setErrors((x) => ({ ...x, consent: undefined }));
                    }}
                    aria-invalid={errors.consent ? true : undefined}
                    aria-describedby={errors.consent ? eid("consent") : undefined}
                  />
                  <span>
                    I confirm the details above are accurate and agree to be contacted by
                    OceanicCoder regarding this enquiry.
                  </span>
                </label>
                <FieldError id={eid("consent")} text={errors.consent} />
                <div
                  className={
                    status === "error" ? "hl-turnstile bf-turnstile-quiet" : "hl-turnstile"
                  }
                >
                  <TurnstileSlot turnstile={turnstile} />
                </div>
              </>
            )}
          </div>

          {status === "error" && (
            <div className="hl-banner hl-banner-error" role="alert" ref={banner} tabIndex={-1}>
              <LuCircleAlert aria-hidden="true" />
              <div>
                <p>
                  Your brief wasn&rsquo;t sent. Please try again, or email{" "}
                  <a href={`mailto:${PERSON.email}`} className="link">
                    {PERSON.email}
                  </a>{" "}
                  so it isn&rsquo;t lost.
                </p>
                {failure && <p className="hl-banner-fallback">Details: {failure}</p>}
              </div>
            </div>
          )}

          <div className="bf-actions">
            {(!autoStep || isAnswered(current.id, form)) && (
              <button
                type="submit"
                className="rd-btn rd-btn-primary bf-next"
                // aria-disabled, not disabled, so focus stays on the button while it sends.
                aria-disabled={sending || undefined}
                aria-busy={sending || undefined}
              >
                {sending ? (
                  <>
                    <LuLoaderCircle className="hl-spin" aria-hidden="true" />
                    <span>Sending…</span>
                  </>
                ) : (
                  <>
                    <span>
                      {isLast ? "Send brief" : reviewing ? "Back to your brief" : "Continue"}
                    </span>
                    <LuArrowRight aria-hidden="true" />
                  </>
                )}
              </button>
            )}
            {current.optional && !isAnswered(current.id, form) && (
              <button
                type="button"
                className="bf-text-btn"
                onClick={() => go(reviewing ? SEND : step + 1)}
              >
                Skip for now
              </button>
            )}
            {step === 0 && (
              <p className="bf-alt">
                Rather talk first?{" "}
                <Link to={`${base}/book`} className="link">
                  Book a call
                </Link>
              </p>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}

function isAnswered(stepId: StepId, f: BriefForm): boolean {
  switch (stepId) {
    case "type":
      return Boolean(f.projectType);
    case "features":
      return f.features.length > 0;
    case "extras":
      return f.hasLogo !== null || f.needsDomain !== null || f.needsHosting !== null;
    case "when":
      return Boolean(f.timeline);
    case "budget":
      return Boolean(f.budgetRange);
    default:
      return true;
  }
}

function Tile({
  id,
  selected,
  multi = false,
  onClick,
  children,
}: {
  id?: string;
  selected: boolean;
  multi?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      id={id}
      type="button"
      className={multi ? "bf-tile bf-tile-multi" : "bf-tile"}
      aria-pressed={selected}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A yes/no pair on one line, e.g. "A domain name: I have one | Register one for me". */
function Pair({
  label,
  value,
  yes,
  no,
  onChange,
}: {
  label: string;
  value: boolean | null;
  yes: string;
  no: string;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="bf-pair">
      <p className="bf-pair-label" id={id}>
        {label}
      </p>
      <div className="bf-seg" role="group" aria-labelledby={id}>
        <Tile selected={value === true} onClick={() => onChange(true)}>
          <span>{yes}</span>
        </Tile>
        <Tile selected={value === false} onClick={() => onChange(false)}>
          <span>{no}</span>
        </Tile>
      </div>
    </div>
  );
}

function TextField({
  id,
  errorId,
  label,
  type = "text",
  autoComplete,
  value,
  error,
  onChange,
  placeholder,
}: {
  id: string;
  errorId: string;
  label: string;
  type?: string;
  autoComplete?: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="hl-field">
      <label htmlFor={id} className="hl-label">
        {label}
      </label>
      <input
        id={id}
        type={type}
        className="hl-input bf-input"
        autoComplete={autoComplete}
        maxLength={type === "email" ? 254 : 120}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        placeholder={placeholder}
      />
      <FieldError id={errorId} text={error} />
    </div>
  );
}

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} className="hl-field-error">
      <LuCircleAlert aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

/**
 * The brief read back as a short letter. Every answer in it is the button
 * that changes it; anything skipped shows as a dashed "+ Add" in its place.
 */
function Letter({ form, onEdit }: { form: BriefForm; onEdit: (step: number) => void }) {
  const type = resolvedType(form);
  const at = (s: StepId) => STEPS.findIndex((x) => x.id === s);
  const picked = form.features.filter((f) => featuresFor(form.projectType).includes(f));
  // `after` is punctuation kept on the same line as its answer.
  const ans = (s: StepId, what: string, text: ReactNode, empty = false, after = "") => {
    const button = (
      <Answer what={what} empty={empty} onClick={() => onEdit(at(s))}>
        {text}
      </Answer>
    );
    return after ? (
      <span className="bf-keep">
        {button}
        {after}
      </span>
    ) : (
      button
    );
  };

  const extras = [
    form.hasLogo === true && "I have a logo",
    form.hasLogo === false && "I need a logo",
    form.needsDomain === false && "I have a domain",
    form.needsDomain === true &&
      `I need a domain${form.domainExtension ? ` (${form.domainExtension})` : ""}`,
    form.needsHosting === false && "I'll handle hosting",
    form.needsHosting === true && "I'd like you to set up hosting",
  ].filter(Boolean) as string[];

  const budget = form.budgetRange ? splitBudget(form.budgetRange) : null;

  return (
    <div className="bf-letter" role="group" aria-label="Your brief">
      <p>
        Hi Illona, I&rsquo;d like you to build {article(type)}{" "}
        {ans("type", "project type", type.toLowerCase(), false, ".")}
      </p>

      <button type="button" className="bf-ans-quote" onClick={() => onEdit(at("idea"))}>
        <span className="sr-only">Change the description: </span>
        {form.description.trim()}
      </button>

      <p>
        {picked.length ? (
          <>It needs {ans("features", "features", listOf(picked), false, ".")}</>
        ) : (
          ans("features", "features", "Add features", true)
        )}
      </p>

      <p>
        {extras.length
          ? ans("extras", "logo, domain and hosting", sentence(extras), false, ".")
          : ans("extras", "logo, domain and hosting", "Add logo, domain and hosting", true)}
      </p>

      <p>
        {!form.timeline ? (
          ans("when", "timeline", "Add a timeline", true)
        ) : form.timeline === "Flexible" ? (
          <>My timeline is {ans("when", "timeline", "flexible", false, ".")}</>
        ) : (
          <>
            I&rsquo;d like it in{" "}
            {ans("when", "timeline", dash(form.timeline).toLowerCase(), false, ".")}
          </>
        )}{" "}
        {!budget ? (
          ans("budget", "budget", "Add a budget", true)
        ) : form.budgetRange === "Not sure yet" ? (
          <>I&rsquo;m {ans("budget", "budget", "not sure about budget yet", false, ".")}</>
        ) : (
          <>
            My budget is {ans("budget", "budget", budget.main, false, budget.hint ? "," : ".")}
            {budget.hint && (
              <>
                {" "}
                <span className="bf-keep">{budget.hint}.</span>
              </>
            )}
          </>
        )}
      </p>

      <p>
        Reply to{" "}
        {ans(
          "you",
          "email",
          form.email.trim(),
          false,
          form.preferredContact === "Email" ? "." : ",",
        )}
        {form.preferredContact !== "Email" && (
          <>
            {" "}
            or on {form.preferredContact} at{" "}
            {ans("you", `${form.preferredContact} number`, form.phone.trim(), false, ".")}
          </>
        )}
      </p>

      <p className="bf-ps">
        {form.notes.trim() ? (
          <>P.S. {ans("you", "note", form.notes.trim())}</>
        ) : (
          ans("you", "note", "Add a P.S.", true)
        )}
      </p>

      <p className="bf-sign">
        <span className="bf-sign-off">Thanks,</span>
        {ans("you", "name", form.name.trim())}
      </p>
    </div>
  );
}

/** One answer inside the letter: tap it to go back and change it. */
function Answer({
  what,
  empty,
  onClick,
  children,
}: {
  what: string;
  empty: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={empty ? "bf-ans bf-ans-empty" : "bf-ans"} onClick={onClick}>
      <span className="sr-only">{empty ? "" : `Change ${what}: `}</span>
      {empty && <span aria-hidden="true">+ </span>}
      {children}
    </button>
  );
}

/** ["a", "b", "c"] -> "a, b and c" */
function listOf(parts: string[]): string {
  return parts.length > 1
    ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
    : (parts[0] ?? "");
}

/** ["a", "b", "c"] -> "A, b and c" */
function sentence(parts: string[]): string {
  const joined =
    parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
