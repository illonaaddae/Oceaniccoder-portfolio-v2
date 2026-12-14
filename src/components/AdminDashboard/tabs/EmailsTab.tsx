import { useEffect, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuBanknote,
  LuBellRing,
  LuCalendarClock,
  LuCalendarOff,
  LuCircleAlert,
  LuCirclePause,
  LuHand,
  LuHourglass,
  LuKeyRound,
  LuLock,
  LuMailWarning,
  LuMailX,
  LuRefreshCw,
  LuSettings,
  LuShieldX,
  LuUnlink,
  LuWrench,
  LuCalendarCheck,
  LuCalendarPlus,
  LuCalendarX,
  LuCircleCheck,
  LuCircleX,
  LuClipboardCheck,
  LuCreditCard,
  LuFileText,
  LuHandshake,
  LuInbox,
  LuLoaderCircle,
  LuMail,
  LuMailOpen,
  LuMegaphone,
  LuMonitor,
  LuMoon,
  LuNewspaper,
  LuReceipt,
  LuReply,
  LuSearch,
  LuSend,
  LuSmartphone,
  LuSun,
  LuText,
  LuTriangleAlert,
  LuUserPlus,
  LuWallet,
  LuQuote,
} from "react-icons/lu";
import {
  fetchEmailPreview,
  sendTestEmail,
  type EmailGroup,
  type EmailPreviewMail,
  type EmailTemplateInfo,
} from "@/services/api/quotes";
import { useDash } from "../shell/DashContext";
import { Alert, Pills, SearchBox, useDebounced } from "./shared/listKit";
import "./Emails/emails.css";

const GROUPS: { id: EmailGroup; label: string }[] = [
  { id: "clients", label: "To clients" },
  { id: "admin", label: "To you" },
];
type Show = "all" | EmailGroup;

/** One icon per email, so the list scans like an inbox. */
export const ICONS: Record<string, IconType> = {
  bookingConfirmation: LuCalendarCheck,
  quoteSent: LuFileText,
  quoteAccepted: LuHandshake,
  paymentRequest: LuWallet,
  paymentReceipt: LuReceipt,
  invoiceSent: LuFileText,
  invoicePaidReceipt: LuReceipt,
  invoicePaidConfirmation: LuCircleCheck,
  inquiryReviewed: LuSearch,
  inquiryQuoted: LuClipboardCheck,
  inquiryWon: LuHandshake,
  inquiryDeclined: LuCircleX,
  messageReply: LuReply,
  testimonialRequest: LuQuote,
  newsletterWelcome: LuUserPlus,
  newsletterIssue: LuNewspaper,
  inquiryReceivedAlert: LuInbox,
  messageReceivedAlert: LuMailOpen,
  bookingHostNotice: LuCalendarPlus,
  bookingHostNoLink: LuCalendarX,
  quoteDecisionAlert: LuCircleCheck,
  quoteDeclinedAlert: LuCircleX,
  paymentAlert: LuBanknote,
  paymentAlertProblem: LuTriangleAlert,
  invoicePaidAlert: LuCreditCard,
  webhookFailed: LuMegaphone,
  maintenanceOffer: LuWrench,
  planScheduled: LuCalendarClock,
  planReceipt: LuReceipt,
  planCancelled: LuCalendarOff,
  planNewAlert: LuWrench,
  planPaymentAlert: LuBanknote,
  planFirstPay: LuWallet,
  planInvoice: LuFileText,
  planMissed: LuCircleAlert,
  planReminder: LuBellRing,
  planStopped: LuCirclePause,
  planMissedAlert: LuCircleAlert,
  planStoppedAlert: LuCirclePause,
  accessCode: LuKeyRound,
  invoiceAccessCode: LuKeyRound,
  receiptAccessCode: LuKeyRound,
  accessLockedAlert: LuLock,
  invoiceAccessLockedAlert: LuLock,
  invoiceAccessLinkBlockedAlert: LuUnlink,
  webhookSignature: LuShieldX,
  webhookRetry: LuRefreshCw,
  webhookUntracked: LuHand,
  webhookEscalation: LuHourglass,
  webhookRecordedRetry: LuMailWarning,
  webhookRecordedConflict: LuMailX,
  webhookInvalidSetting: LuSettings,
  billReminder: LuBellRing,
};

const SHOW_KEY = "oc-admin-email-show";

function readShow(): Show {
  try {
    const v = localStorage.getItem(SHOW_KEY);
    return v === "clients" || v === "admin" ? v : "all";
  } catch {
    return "all";
  }
}

function writeShow(v: Show) {
  try {
    localStorage.setItem(SHOW_KEY, v);
  } catch {
    /* storage unavailable; the filter just won't remember */
  }
}

// The emails are a 600px card with a 20px margin each side. A desktop preview box narrower
// than this scales the email down to fit rather than cutting off its right edge.
const DESKTOP_WIDTH = 640;

const DARK_QUERY = "@media (prefers-color-scheme:dark)";

/**
 * The emails carry their own dark styles behind a prefers-color-scheme query,
 * which an iframe answers from the operating system. Rewrite the query so the
 * preview shows the chosen appearance whatever the OS is set to.
 */
export function withAppearance(html: string, appearance: "light" | "dark"): string {
  return html.split(DARK_QUERY).join(appearance === "dark" ? "@media all" : "@media not all");
}

const matches = (t: EmailTemplateInfo, q: string) => {
  const s = q.trim().toLowerCase();
  return !s || [t.name, t.when, t.subject].some((v) => v.toLowerCase().includes(s));
};

/** See every email before a client does, and send yourself a test. */
export default function EmailsTab(_props: { theme: string }) {
  const { toast } = useDash();
  const [templates, setTemplates] = useState<EmailTemplateInfo[] | null>(null);
  const [from, setFrom] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<EmailPreviewMail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);
  const [showText, setShowText] = useState(false);
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const [appearance, setAppearance] = useState<"light" | "dark">("light");
  const [show, setShow] = useState<Show>(readShow);
  const [search, setSearch] = useState("");
  const panelRef = useRef<HTMLElement>(null);
  // Only a preview she picked is announced, not the first one on page load.
  const picked = useRef(false);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const [frameBoxWidth, setFrameBoxWidth] = useState(0);

  useEffect(() => {
    const box = frameBoxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setFrameBoxWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchEmailPreview()
      .then((r) => {
        if (cancelled) return;
        const list = r.templates || [];
        setTemplates(list);
        setFrom(r.from || "");
        setSelected(list[0]?.id ?? null);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setTemplates([]);
        setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setPreview(null);
    setStatus("");
    setError(null);
    setShowText(false);
    fetchEmailPreview(selected)
      .then((r) => {
        if (cancelled) return;
        setPreview(r);
        if (picked.current) setStatus(`Preview loaded: ${r.subject}`);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const all = useMemo(() => templates ?? [], [templates]);
  const searched = useMemo(() => all.filter((t) => matches(t, search)), [all, search]);
  const groups = GROUPS.filter((g) => show === "all" || show === g.id)
    .map((g) => ({ ...g, list: searched.filter((t) => t.group === g.id) }))
    .filter((g) => g.list.length > 0);
  const shownCount = groups.reduce((n, g) => n + g.list.length, 0);
  const narrowed = show !== "all" || search.trim() !== "";
  const shownStatus = useDebounced(narrowed ? `${shownCount} shown.` : "", 700);

  const current = all.find((t) => t.id === selected) ?? null;
  const CurrentIcon = (current && ICONS[current.id]) || LuMail;
  const fit =
    width === "desktop" && frameBoxWidth > 0 && frameBoxWidth < DESKTOP_WIDTH
      ? frameBoxWidth / DESKTOP_WIDTH
      : 1;

  const changeShow = (v: Show) => {
    setShow(v);
    writeShow(v);
  };

  // Below 1024px the list sits above the preview, so bring the preview into view after a pick.
  const pick = (id: string) => {
    picked.current = true;
    setSelected(id);
    if (typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(min-width: 1024px)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const handleSend = () => {
    if (!selected || sending) return;
    setSending(true);
    setStatus("");
    setError(null);
    setStatus("Sending a test email…");
    sendTestEmail(selected)
      .then((r) => {
        // The toast stays live outside the page, so it announces the result.
        setStatus("");
        toast.success(`Sent to ${r.to}. Check your inbox.`);
      })
      .catch((e: Error) => {
        setStatus("");
        setError(e.message);
      })
      .finally(() => setSending(false));
  };

  return (
    <div className="cw lp em">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Emails</h1>
          <p className="cw-lede">
            {templates
              ? `${templates.length} ${templates.length === 1 ? "email" : "emails"}`
              : "Loading emails…"}
          </p>
        </div>
      </header>

      <p className="sr-only" role="status">
        {shownStatus}
      </p>

      {templates !== null && all.length > 0 && (
        <div className="em-tools">
          <Pills
            label="Show emails"
            pills={[
              { key: "all" as Show, label: "All", n: searched.length },
              ...GROUPS.map((g) => ({
                key: g.id as Show,
                label: g.label,
                n: searched.filter((t) => t.group === g.id).length,
              })),
            ]}
            value={show}
            onChange={changeShow}
          />
          <SearchBox
            label="Search emails"
            value={search}
            onChange={setSearch}
            placeholder="Email name, when it's sent, or subject"
          />
        </div>
      )}

      <div className="em-split">
        <nav aria-label="Emails" className="em-nav">
          {templates === null && (
            <div className="em-skel" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className="cw-skel" />
              ))}
            </div>
          )}
          {templates !== null && all.length === 0 && (
            <p className="em-none cw-meta">No emails found.</p>
          )}
          {all.length > 0 && groups.length === 0 && (
            <p className="em-none cw-meta">No emails match your search.</p>
          )}
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`email-group-${g.id}`} className="em-group">
              <h2 id={`email-group-${g.id}`} className="em-group-title">
                {g.label}
                <span className="dash-pill-n">{g.list.length}</span>
              </h2>
              {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
              <ul role="list">
                {g.list.map((t) => {
                  const Icon = ICONS[t.id] ?? LuMail;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        className="em-row"
                        onClick={() => pick(t.id)}
                        aria-current={t.id === selected ? "true" : undefined}
                      >
                        <span className="ql-icon" aria-hidden="true">
                          <Icon />
                        </span>
                        <span className="em-row-text">
                          <span className="em-row-name">{t.name}</span>
                          <span className="cw-meta">{t.when}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        {/* The list scrolls with the page; the preview stays pinned beside it with its own scroll. */}
        <section ref={panelRef} aria-label="Preview" className="em-preview">
          <div className="em-head">
            <span className="qw-chip" aria-hidden="true">
              <CurrentIcon />
            </span>
            <div className="em-head-text">
              <h2 className="em-subject">{preview?.subject ?? current?.subject ?? ""}</h2>
              <p className="cw-meta em-from">
                From OceanicCoder &lt;{from || "…"}&gt;
                {current ? ` · ${current.when}` : ""}
              </p>
            </div>
          </div>
          <div className="em-bar">
            <div className="em-toggles">
              <div className="dash-pills em-seg" role="group" aria-label="Preview width">
                {(["desktop", "mobile"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    className="dash-pill em-icon-pill"
                    onClick={() => setWidth(w)}
                    aria-pressed={width === w}
                    aria-label={`${w === "desktop" ? "Desktop" : "Mobile"} width`}
                  >
                    {w === "desktop" ? (
                      <LuMonitor aria-hidden="true" />
                    ) : (
                      <LuSmartphone aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
              <div className="dash-pills em-seg" role="group" aria-label="Preview appearance">
                {(["light", "dark"] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="dash-pill em-icon-pill"
                    onClick={() => setAppearance(a)}
                    aria-pressed={appearance === a}
                    aria-label={`${a === "light" ? "Light" : "Dark"} mail app`}
                  >
                    {a === "light" ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="dash-pill"
                onClick={() => {
                  setShowText(!showText);
                  setStatus(showText ? "Showing the email." : "Showing the plain text.");
                }}
                aria-pressed={showText}
              >
                <LuText aria-hidden="true" /> Plain text
              </button>
            </div>
            {/* aria-disabled, not disabled: focus stays on the button while it sends. */}
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              onClick={handleSend}
              aria-disabled={sending || !selected || undefined}
            >
              {sending ? (
                <LuLoaderCircle aria-hidden="true" className="cw-spin" />
              ) : (
                <LuSend aria-hidden="true" />
              )}
              {sending ? "Sending…" : "Send me a test"}
            </button>
          </div>

          <p className="sr-only" role="status">
            {status}
          </p>
          {error && (
            <div className="em-alert">
              <Alert onDismiss={() => setError(null)}>{error}</Alert>
            </div>
          )}

          <div ref={frameBoxRef} className="em-frame-box">
            {selected && !preview && !error && (
              <div className="em-frame-skel" aria-hidden="true">
                <span className="cw-skel" />
              </div>
            )}
            {preview &&
              (showText ? (
                // Focusable, so the keyboard can scroll it.
                <pre
                  className="em-text"

                  tabIndex={0}
                  role="region"
                  aria-label={`Plain text of ${current?.name ?? "the email"}`}
                >
                  {preview.text}
                </pre>
              ) : (
                <div className="em-frame-wrap" data-fit={fit < 1 ? "" : undefined}>
                  <iframe
                    key={`${selected}-${width}`}
                    title={`Preview: ${current?.name ?? selected}`}
                    srcDoc={withAppearance(preview.html ?? "", appearance)}
                    sandbox=""
                    className="em-frame"
                    data-width={width}
                    style={
                      fit < 1
                        ? {
                            width: DESKTOP_WIDTH,
                            height: `${100 / fit}%`,
                            transform: `scale(${fit})`,
                            transformOrigin: "top left",
                          }
                        : undefined
                    }
                  />
                </div>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
}
