import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import PageMeta from "./PageMeta";
import { PAGES } from "./seo";
import { FaGithub, FaInstagram, FaLinkedin, FaXTwitter } from "react-icons/fa6";
import {
  LuArrowRight,
  LuArrowUpRight,
  LuCalendar,
  LuCheck,
  LuCircleAlert,
  LuCopy,
  LuLoaderCircle,
} from "react-icons/lu";
import { Link, useSearchParams } from "react-router-dom";
import { useTurnstile } from "@/hooks/useTurnstile";
import TurnstileSlot from "../components/TurnstileSlot";
import { submitContactForm } from "../components/Contact/submitContactForm";
import { validateForm } from "../components/Contact/validateForm";
import { PERSON } from "./data";
import { sendErrorDetail } from "./sendError";
import {
  HELLO_TOPICS,
  MAX_SUBJECT_INPUT,
  composeSubject,
  getTopic,
  topicFromQuery,
  type TopicId,
} from "./hello/topics";
import {
  MAX_EMAIL,
  MAX_MESSAGE,
  MAX_NAME,
  MIN_MESSAGE,
  validateField,
  validateHelloFields,
  type HelloFieldErrors,
  type HelloFieldName,
  type HelloFormValues,
} from "./hello/validateHello";
import { sitePath } from "./base";

type SubmitStatus = "idle" | "sending" | "success" | "error";

const EMPTY_FORM: HelloFormValues = {
  name: "",
  email: "",
  subject: "",
  message: "",
};

const PROFILES = [
  { label: "GitHub", href: PERSON.github, Icon: FaGithub },
  { label: "LinkedIn", href: PERSON.linkedin, Icon: FaLinkedin },
  { label: "X", href: PERSON.x, Icon: FaXTwitter },
  { label: "Instagram", href: PERSON.instagram, Icon: FaInstagram },
];

function formatErrorMessage(err: unknown): string {
  if (err instanceof TypeError) {
    return `Your connection dropped. Check it and try again, or email ${PERSON.email} directly.`;
  }
  return (
    sendErrorDetail(err) ||
    `Your message wasn't sent. Please try again, or email ${PERSON.email} directly.`
  );
}

function formatAccraTime(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
}

function LocalTime() {
  const [time, setTime] = useState(formatAccraTime);
  useEffect(() => {
    const id = window.setInterval(() => setTime(formatAccraTime()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <time className="mono hl-clock" aria-label={`Local time in Accra is ${time} GMT`}>
      {time} GMT
    </time>
  );
}

function CopyEmailButton({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setAnnouncement("Email address copied.");
    } catch {
      setCopied(false);
      setAnnouncement("Could not copy automatically. Use the email link instead.");
    }
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      setAnnouncement("");
    }, 2400);
  };

  return (
    <span className="hl-copy-wrap">
      <button type="button" className="hl-copy-btn" onClick={handleCopy}>
        {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
        <span>{copied ? "Copied" : "Copy"}</span>
        <span className="sr-only"> email address</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </span>
  );
}

/**
 * Say hello page: large display heading with reply promise (metic.,
 * replacements 13), Wabi-style raised panel holding the live contact form
 * (her-picks 02), and hairline-ruled direct details with a call booking link.
 */
export default function HelloPage() {
  const [searchParams] = useSearchParams();
  const aboutParam = searchParams.get("about");

  const [topic, setTopic] = useState<TopicId>(() => topicFromQuery(aboutParam));
  const [values, setValues] = useState<HelloFormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<HelloFieldErrors>({});
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("");

  const lastSubmissionRef = useRef<number | null>(null);
  const formStartTimeRef = useRef<number>(Date.now());
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const turnstile = useTurnstile();
  const idPrefix = useId();
  const ids = {
    pageTitle: `${idPrefix}-title`,
    formTitle: `${idPrefix}-form-title`,
    callTitle: `${idPrefix}-call-title`,
    name: `${idPrefix}-name`,
    nameError: `${idPrefix}-name-error`,
    email: `${idPrefix}-email`,
    emailError: `${idPrefix}-email-error`,
    subject: `${idPrefix}-subject`,
    subjectHint: `${idPrefix}-subject-hint`,
    subjectError: `${idPrefix}-subject-error`,
    message: `${idPrefix}-message`,
    messageHint: `${idPrefix}-message-hint`,
    messageError: `${idPrefix}-message-error`,
  };

  useEffect(() => {
    if (aboutParam !== null) {
      setTopic(topicFromQuery(aboutParam));
    }
  }, [aboutParam]);

  const activeTopic = getTopic(topic);
  const isSending = status === "sending";
  const showDirectEmailHint =
    status === "error" &&
    !statusMessage.includes(PERSON.email) &&
    !statusMessage.toLowerCase().includes("email");

  const focusField = (field: HelloFieldName) => {
    const refs: Record<HelloFieldName, HTMLInputElement | HTMLTextAreaElement | null> = {
      name: nameRef.current,
      email: emailRef.current,
      subject: subjectRef.current,
      message: messageRef.current,
    };
    const el = refs[field];
    if (!el) return;
    el.focus({ preventScroll: true });
    el.closest(".hl-field")?.scrollIntoView?.({ block: "center" });
  };

  const handleFieldChange =
    (field: HelloFieldName) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const nextValue = e.target.value;
      setValues((prev) => ({ ...prev, [field]: nextValue }));

      if (fieldErrors[field]) {
        const nextError = validateField(field, nextValue);
        setFieldErrors((prev) => ({ ...prev, [field]: nextError }));
      }
      if (status === "success" || status === "error") {
        setStatus("idle");
        setStatusMessage("");
      }
    };

  const handleFieldBlur = (field: HelloFieldName) => () => {
    // Only validate on blur when a field has content or already showed an error.
    if (!values[field].trim() && !fieldErrors[field]) return;
    const error = validateField(field, values[field]);
    setFieldErrors((prev) => ({ ...prev, [field]: error }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSending) return;

    const { errors, firstInvalid } = validateHelloFields(values);
    if (firstInvalid) {
      setFieldErrors(errors);
      setStatus("idle");
      setStatusMessage("");
      focusField(firstInvalid);
      return;
    }

    setFieldErrors({});

    const rawFormData = new FormData(e.currentTarget);
    const guard = validateForm(rawFormData, lastSubmissionRef.current, formStartTimeRef.current);
    if (!guard.valid) {
      setStatus("error");
      setStatusMessage(guard.message ?? "Please check the form and try again.");
      return;
    }

    setStatus("sending");
    setStatusMessage("Sending your message...");

    try {
      const payload = {
        name: values.name.trim(),
        email: values.email.trim(),
        subject: composeSubject(topic, values.subject),
        message: values.message.trim(),
      };
      const result = await submitContactForm(payload, turnstile.token);
      turnstile.reset();
      lastSubmissionRef.current = Date.now();
      formStartTimeRef.current = Date.now();
      setValues(EMPTY_FORM);
      setFieldErrors({});
      setStatus("success");
      setStatusMessage(result.message);
    } catch (err) {
      // Only reset when a token existed; when null, the widget is still finishing.
      if (turnstile.token) turnstile.reset();
      setStatus("error");
      setStatusMessage(formatErrorMessage(err));
    }
  };

  const messageDescribedBy = fieldErrors.message
    ? `${ids.messageHint} ${ids.messageError}`
    : ids.messageHint;
  const subjectDescribedBy = fieldErrors.subject
    ? `${ids.subjectHint} ${ids.subjectError}`
    : ids.subjectHint;

  return (
    <>
      <PageMeta {...PAGES.hello} />

      <section className="wrap hl-page" aria-labelledby={ids.pageTitle}>
        <header className="hl-top">
          <h1 id={ids.pageTitle} className="hl-title">
            Say hello.
          </h1>
          <p className="hl-lede">
            Hiring for an engineering team, exploring a collaboration, or inviting me to speak or
            mentor. I reply {PERSON.replyTime}.
          </p>
        </header>

        <div className="hl-grid">
          <div className="hl-panel">
            <div className="hl-panel-head">
              <h2 id={ids.formTitle} className="hl-panel-title">
                Send a message
              </h2>
              <p className="hl-panel-note">
                Pick a topic so I know the context, then drop a short note.
              </p>
            </div>

            <form
              className="hl-form"
              aria-labelledby={ids.formTitle}
              onSubmit={handleSubmit}
              noValidate
            >
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                className="hl-hp"
                aria-hidden="true"
              />

              <fieldset className="hl-topics">
                <legend className="hl-label">What is this about?</legend>
                <div className="hl-topic-list">
                  {HELLO_TOPICS.map((item) => {
                    const checked = topic === item.id;
                    return (
                      <label
                        key={item.id}
                        className="hl-topic"
                        data-selected={checked || undefined}
                      >
                        <input
                          type="radio"
                          name="topic"
                          value={item.id}
                          checked={checked}
                          onChange={() => {
                            if (!isSending) setTopic(item.id);
                          }}
                          aria-disabled={isSending || undefined}
                          className="sr-only"
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="hl-row">
                <div className="hl-field">
                  <label htmlFor={ids.name} className="hl-label">
                    Name{" "}
                    <span className="hl-req" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    ref={nameRef}
                    id={ids.name}
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={MAX_NAME}
                    value={values.name}
                    onChange={handleFieldChange("name")}
                    onBlur={handleFieldBlur("name")}
                    readOnly={isSending}
                    aria-invalid={fieldErrors.name ? true : undefined}
                    aria-describedby={fieldErrors.name ? ids.nameError : undefined}
                    placeholder="Your name"
                    className="hl-input"
                  />
                  {fieldErrors.name && (
                    <p id={ids.nameError} className="hl-field-error">
                      <LuCircleAlert aria-hidden="true" />
                      <span>{fieldErrors.name}</span>
                    </p>
                  )}
                </div>

                <div className="hl-field">
                  <label htmlFor={ids.email} className="hl-label">
                    Email{" "}
                    <span className="hl-req" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    ref={emailRef}
                    id={ids.email}
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={MAX_EMAIL}
                    value={values.email}
                    onChange={handleFieldChange("email")}
                    onBlur={handleFieldBlur("email")}
                    readOnly={isSending}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={fieldErrors.email ? ids.emailError : undefined}
                    placeholder="you@company.com"
                    className="hl-input"
                  />
                  {fieldErrors.email && (
                    <p id={ids.emailError} className="hl-field-error">
                      <LuCircleAlert aria-hidden="true" />
                      <span>{fieldErrors.email}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="hl-field">
                <div className="hl-label-row">
                  <label htmlFor={ids.subject} className="hl-label">
                    Subject
                  </label>
                  <span id={ids.subjectHint} className="hl-hint">
                    Optional, paired with &ldquo;{activeTopic.label}&rdquo;
                  </span>
                </div>
                <input
                  ref={subjectRef}
                  id={ids.subject}
                  name="subject"
                  type="text"
                  maxLength={MAX_SUBJECT_INPUT}
                  value={values.subject}
                  onChange={handleFieldChange("subject")}
                  onBlur={handleFieldBlur("subject")}
                  readOnly={isSending}
                  aria-invalid={fieldErrors.subject ? true : undefined}
                  aria-describedby={subjectDescribedBy}
                  placeholder={activeTopic.subjectPlaceholder}
                  className="hl-input"
                />
                {fieldErrors.subject && (
                  <p id={ids.subjectError} className="hl-field-error">
                    <LuCircleAlert aria-hidden="true" />
                    <span>{fieldErrors.subject}</span>
                  </p>
                )}
              </div>

              <div className="hl-field">
                <div className="hl-label-row">
                  <label htmlFor={ids.message} className="hl-label">
                    Message{" "}
                    <span className="hl-req" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <span id={ids.messageHint} className="hl-hint">
                    At least {MIN_MESSAGE} characters
                  </span>
                </div>
                <textarea
                  ref={messageRef}
                  id={ids.message}
                  name="message"
                  rows={6}
                  required
                  minLength={MIN_MESSAGE}
                  maxLength={MAX_MESSAGE}
                  value={values.message}
                  onChange={handleFieldChange("message")}
                  onBlur={handleFieldBlur("message")}
                  readOnly={isSending}
                  aria-invalid={fieldErrors.message ? true : undefined}
                  aria-describedby={messageDescribedBy}
                  placeholder={activeTopic.messagePlaceholder}
                  className="hl-input hl-textarea"
                />
                {fieldErrors.message && (
                  <p id={ids.messageError} className="hl-field-error">
                    <LuCircleAlert aria-hidden="true" />
                    <span>{fieldErrors.message}</span>
                  </p>
                )}
              </div>

              <div className="hl-turnstile">
                <TurnstileSlot turnstile={turnstile} />
              </div>

              <div className="hl-live" aria-live="polite" aria-atomic="true">
                {status === "sending" && (
                  <p className="hl-banner hl-banner-sending" role="status">
                    <LuLoaderCircle className="hl-spin" aria-hidden="true" />
                    <span>{statusMessage}</span>
                  </p>
                )}
                {status === "success" && (
                  <div className="hl-banner hl-banner-success" role="status">
                    <LuCheck aria-hidden="true" />
                    <div>
                      <p className="hl-banner-title">Message sent</p>
                      <p>{statusMessage}</p>
                    </div>
                  </div>
                )}
              </div>

              {status === "error" && (
                <div
                  className="hl-banner hl-banner-error"
                  role="alert"
                  aria-live="assertive"
                  aria-atomic="true"
                >
                  <LuCircleAlert aria-hidden="true" />
                  <div>
                    <p>{statusMessage}</p>
                    {showDirectEmailHint && (
                      <p className="hl-banner-fallback">
                        You can also write directly to{" "}
                        <a href={`mailto:${PERSON.email}`} className="link">
                          {PERSON.email}
                        </a>
                        .
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="hl-submit-row">
                {/* While it sends, the button and the fields keep focus:
                    aria-disabled and read-only, not disabled. handleSubmit
                    turns the extra presses away. */}
                <button
                  type="submit"
                  className="rd-btn rd-btn-primary hl-submit"
                  aria-disabled={isSending || undefined}
                  aria-busy={isSending || undefined}
                >
                  {isSending ? (
                    <>
                      <LuLoaderCircle className="hl-spin" aria-hidden="true" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <span>Send message</span>
                      <LuArrowRight aria-hidden="true" />
                    </>
                  )}
                </button>
                <p className="hl-privacy">
                  <span>Only used to reply to your message.</span>
                  <Link to={sitePath("privacy")} className="link">
                    Privacy notice
                  </Link>
                </p>
              </div>
            </form>
          </div>

          <aside className="hl-side" aria-label="Other ways to reach Illona">
            <div className="hl-call">
              <div className="hl-call-head">
                <LuCalendar className="hl-call-icon" aria-hidden="true" />
                <h2 id={ids.callTitle} className="hl-call-title">
                  Prefer a call?
                </h2>
              </div>
              <p className="hl-call-body">
                Pick a time straight on my calendar for hiring chats, technical collaboration, or
                mentorship.
              </p>
              <Link to={sitePath("book")} className="rd-btn rd-btn-secondary hl-call-btn">
                Book a call <LuArrowUpRight aria-hidden="true" />
              </Link>
            </div>

            <dl className="hl-details">
              <div>
                <dt>Email</dt>
                <dd className="hl-email-dd">
                  <a href={`mailto:${PERSON.email}`} className="hl-email-link">
                    {PERSON.email}
                  </a>
                  <CopyEmailButton email={PERSON.email} />
                </dd>
              </div>

              <div>
                <dt>Reply time</dt>
                <dd>Usually {PERSON.replyTime}</dd>
              </div>

              <div>
                <dt>Based in</dt>
                <dd className="hl-place-dd">
                  <span>{PERSON.city}, Ghana</span>
                  <span className="hl-place-sep" aria-hidden="true">
                    ·
                  </span>
                  <LocalTime />
                </dd>
              </div>

              <div>
                <dt>Profiles</dt>
                <dd>
                  <ul className="hl-profiles">
                    {PROFILES.map(({ label, href, Icon }) => (
                      <li key={label}>
                        <a href={href} target="_blank" rel="noreferrer">
                          <Icon aria-hidden="true" />
                          <span>{label}</span>
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>
    </>
  );
}
