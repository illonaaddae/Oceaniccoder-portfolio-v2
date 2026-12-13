import { useEffect, useState, useCallback } from "react";
import type { IconType } from "react-icons";
import {
  LuBan,
  LuBanknote,
  LuCheck,
  LuChevronRight,
  LuClock,
  LuCopy,
  LuExternalLink,
  LuEye,
  LuFilePen,
  LuFileText,
  LuInbox,
  LuLayers,
  LuListChecks,
  LuMail,
  LuMessageCircle,
  LuPhone,
  LuReceipt,
  LuRefreshCw,
  LuRotateCcw,
  LuStickyNote,
  LuTrash2,
  LuTriangleAlert,
  LuTrophy,
  LuUser,
  LuX,
} from "react-icons/lu";
import { getInquiries, updateInquiry, deleteInquiry } from "@/services/api/inquiries";
import { getInvoices } from "@/services/api/invoices";
import { isArchivedInvoice } from "./invoiceArchive";
import type { ProjectInquiry, Invoice } from "@/types";
import InvoiceModal from "./ClientWork/InvoiceModal";
import QuoteEditor from "./Quotes/QuoteEditor";
import { draftFromInquiry } from "./Quotes/draftFromInquiry";
import { useConfirm } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "@/services/api/adminHeaders";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { DetailDrawer, DrawerSection } from "../shell/DetailDrawer";
import { StatusStepper } from "./ClientWork/StatusStepper";
import "./ClientWork/clientWork.css";

const PAGE_SIZE = 10;
const BRIEF_URL = "https://oceaniccoder.dev/brief";

type Status = ProjectInquiry["status"];
type StatusFilter = "all" | Status;

interface ClientWorkTabProps {
  theme: "light" | "dark";
  /** Opens the Quotes tab's full-page editor prefilled from this inquiry. */
  onCreateQuote?: (inquiry: ProjectInquiry) => void;
}

/** The word carries the status; the dot's colour only helps. */
const STATUS: Record<Status, { label: string; tone: "info" | "plain" | "ok" | "danger" }> = {
  new: { label: "New", tone: "info" },
  reviewed: { label: "Reviewed", tone: "plain" },
  quoted: { label: "Quoted", tone: "info" },
  won: { label: "Won", tone: "ok" },
  declined: { label: "Declined", tone: "danger" },
};
/** The confirm's icon for each move, matching the stepper. */
const STATUS_ICON: Record<Status, IconType> = {
  new: LuRotateCcw,
  reviewed: LuEye,
  quoted: LuFilePen,
  won: LuTrophy,
  declined: LuBan,
};
const STATUS_ORDER: Status[] = ["new", "reviewed", "quoted", "won", "declined"];

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "?"
  );
}

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
function received(dateStr?: string) {
  if (!dateStr) return "Recently";
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? "Recently" : dayFmt.format(d);
}

export default function ClientWorkTab({ theme, onCreateQuote }: ClientWorkTabProps) {
  const confirm = useConfirm();
  const { toast, refreshWaiting } = useDash();
  const [inquiries, setInquiries] = useState<ProjectInquiry[]>([]);
  const [invoicesByInquiry, setInvoicesByInquiry] = useState<Record<string, Invoice[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invoiceTarget, setInvoiceTarget] = useState<{
    inquiry: ProjectInquiry;
    existing?: Invoice;
  } | null>(null);
  const [quoteFor, setQuoteFor] = useState<ProjectInquiry | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState<StatusFilter>("all");
  const [statusEmailError, setStatusEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [inqs, invs] = await Promise.all([getInquiries(), getInvoices()]);
      setInquiries(inqs);
      const map: Record<string, Invoice[]> = {};
      for (const inv of invs) {
        // Archived (unpaid) invoices are set aside; a paid one always counts.
        if (inv.inquiryId && !isArchivedInvoice(inv)) {
          map[inv.inquiryId] = [...(map[inv.inquiryId] ?? []), inv];
        }
      }
      setInvoicesByInquiry(map);
    } catch (err) {
      console.error("Client work failed to load:", err);
      setLoadError("Couldn't load the briefs. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (id: string, status: ProjectInquiry["status"]) => {
    const inq = inquiries.find((i) => i.$id === id);
    const before = inq?.status;
    setInquiries((prev) => prev.map((i) => (i.$id === id ? { ...i, status } : i)));
    try {
      await updateInquiry(id, { status });
    } catch (err) {
      // Put it back: the list showed the new status before the save.
      console.error("Status change failed:", err);
      if (before) {
        setInquiries((prev) => prev.map((i) => (i.$id === id ? { ...i, status: before } : i)));
      }
      toast.error("Couldn't save that change. Check your connection and try again.");
      return;
    }
    refreshWaiting();
    const label = STATUS[status].label.toLowerCase();

    // Only manual changes here email the client. When the quote flow moves an
    // inquiry itself (sending a quote → quoted, the client accepting → won),
    // the quote and quote-accepted emails already tell them, so nothing more goes.
    if (status === "reviewed" || status === "quoted" || status === "won" || status === "declined") {
      if (inq) {
        // Was `void fetch(...)` — the response was discarded, so a failed status
        // email left no trace anywhere. The status still flipped in the UI, so it
        // looked like the client had been notified when they had not.
        setStatusEmailError(null);
        try {
          const res = await fetch(apiUrl("/api/send-inquiry-status"), {
            method: "POST",
            headers: await adminHeaders(),
            body: JSON.stringify({
              status,
              clientName: inq.name,
              clientEmail: inq.email,
              projectType: inq.projectType,
            }),
          });
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            setStatusEmailError(
              `Status saved as "${status}", but the notification email to ${inq.email} failed ` +
                `(${res.status}: ${body.error ?? "unknown error"}). They have NOT been told.`,
            );
          } else {
            const body = (await res.json().catch(() => ({}))) as { skipped?: boolean };
            // The function returns { skipped: true } for a status with no
            // template — a silent no-op that otherwise looks like success.
            if (body.skipped) {
              setStatusEmailError(
                `No email template exists for status "${status}". ${inq.email} was not notified.`,
              );
            } else {
              toast.success(`Marked ${label}. ${inq.name} was emailed.`);
            }
          }
        } catch (err) {
          console.error("Status email failed:", err);
          setStatusEmailError(
            `Status saved as "${status}", but the notification email to ${inq.email} could not be ` +
              `sent: ${err instanceof Error ? err.message : "unknown error"}. They have NOT been told.`,
          );
        }
      }
    } else {
      toast.success(status === "new" ? `Reopened. Back to new.` : `Marked ${label}.`);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      message: "Delete inquiry?",
      description: "This will permanently remove the inquiry.",
    });
    if (!ok) return;
    await deleteInquiry(id);
    setOpenId(null);
    setInquiries((prev) => prev.filter((i) => i.$id !== id));
  };

  /** Each step asks first: every change but a reopen emails the client. */
  const askStatus = async (inq: ProjectInquiry, next: Status) => {
    if (next === inq.status) return;
    const label = STATUS[next].label;
    const reopen = next === "new";
    const ok = await confirm({
      message: reopen
        ? `Reopen ${inq.name}'s brief?`
        : `Mark ${inq.name}'s brief as ${label.toLowerCase()}?`,
      description: reopen
        ? "It goes back to New. Nothing is sent."
        : `${inq.name} gets an email at ${inq.email} saying so.`,
      confirmLabel: reopen ? "Reopen" : `Mark ${label.toLowerCase()}`,
      variant: next === "declined" ? "danger" : "neutral",
      icon: STATUS_ICON[next],
    });
    if (ok) await handleStatusChange(inq.$id, next);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(BRIEF_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an old browser, or permission refused): the link is on screen to copy by hand.
    }
  };

  const countBy = (st: Status) => inquiries.filter((i) => i.status === st).length;
  const filters: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all" as StatusFilter, label: "All", count: inquiries.length },
    ...STATUS_ORDER.map((st) => ({
      key: st as StatusFilter,
      label: STATUS[st].label,
      count: countBy(st),
    })),
  ].filter((f) => f.key === "all" || f.count > 0 || f.key === activeStatus);

  const filtered =
    activeStatus === "all" ? inquiries : inquiries.filter((i) => i.status === activeStatus);
  const { page, setPage, pageItems, totalItems } = usePagination(filtered, PAGE_SIZE);
  const open = inquiries.find((i) => i.$id === openId) ?? null;
  const newCount = countBy("new");

  // While the drawer is open the page behind it is inert, so the alert shows
  // in the drawer, where it is announced and its button can be reached.
  const emailAlert = statusEmailError && (
    <div className="cw-alert" role="alert">
      <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
      <p>{statusEmailError}</p>
      <button
        type="button"
        className="cw-alert-x"
        aria-label="Dismiss"
        onClick={() => setStatusEmailError(null)}
      >
        <LuX aria-hidden="true" />
      </button>
    </div>
  );

  // Without a tab switcher (tests, embeds), the editor takes over this tab.
  if (quoteFor)
    return (
      <QuoteEditor
        theme={theme}
        initial={draftFromInquiry(quoteFor)}
        onClose={() => setQuoteFor(null)}
        onSaved={() => {
          setQuoteFor(null);
          toast.success("Quote saved as a draft. Open Quotes to preview and send it.");
        }}
      />
    );

  return (
    <div className="cw">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Client work</h1>
          <p className="cw-lede" role="status">
            {loading
              ? "Loading briefs…"
              : `${inquiries.length} ${inquiries.length === 1 ? "brief" : "briefs"}${
                  newCount ? `, ${newCount} new` : ""
                }`}
          </p>
        </div>
        <div className="cw-head-actions">
          <a
            className="rd-btn rd-btn-secondary cw-btn"
            href="/brief"
            target="_blank"
            rel="noopener noreferrer"
          >
            <LuExternalLink aria-hidden="true" /> View form
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
            onClick={() => void load()}
            aria-label="Refresh"
            disabled={loading}
          >
            <LuRefreshCw aria-hidden="true" className={loading ? "cw-spin" : undefined} />
          </button>
        </div>
      </header>

      <div className="cw-share">
        <span className="cw-share-icon" aria-hidden="true">
          <LuInbox />
        </span>
        <div className="cw-share-text">
          <p className="cw-share-title">Your brief link</p>
          <p className="cw-meta">Send it to anyone who wants to work with you.</p>
        </div>
        <code className="cw-share-url">oceaniccoder.dev/brief</code>
        <button
          type="button"
          className="rd-btn rd-btn-secondary cw-btn"
          onClick={() => void copyLink()}
        >
          {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
        <span className="sr-only" aria-live="polite">
          {copied ? "Link copied" : ""}
        </span>
      </div>

      {statusEmailError && !open && emailAlert}

      {loadError && (
        <div className="cw-alert" role="alert">
          <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
          <p>{loadError}</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => void load()}
          >
            <LuRefreshCw aria-hidden="true" /> Try again
          </button>
        </div>
      )}

      {!loading && inquiries.length > 0 && (
        <div className="dash-pills" role="group" aria-label="Show briefs">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              className="dash-pill"
              aria-pressed={activeStatus === f.key}
              onClick={() => {
                setActiveStatus(f.key);
                setPage(1);
              }}
            >
              {f.label}
              <span className="dash-pill-n">{f.count}</span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : inquiries.length === 0 && !loadError ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuInbox />
          </span>
          <p className="cw-empty-title">No briefs yet</p>
          <p className="cw-meta">Share your brief link and new projects land here.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="cw-empty">
          <p className="cw-empty-title">No briefs in this view</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => setActiveStatus("all")}
          >
            Show all
          </button>
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols" aria-hidden="true">
              <span>Client</span>
              <span>Project</span>
              <span>Budget</span>
              <span>Timeline</span>
              <span>Status</span>
              <span>Received</span>
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list">
              {pageItems.map((inq) => {
                const st = STATUS[inq.status] ?? STATUS.new;
                return (
                  <li key={inq.$id}>
                    <button
                      type="button"
                      className="cw-row"
                      aria-haspopup="dialog"
                      data-new={inq.status === "new" || undefined}
                      onClick={() => setOpenId(inq.$id)}
                    >
                      <span className="cw-who">
                        <span className="cw-avatar" aria-hidden="true">
                          {initials(inq.name)}
                        </span>
                        <span className="cw-who-text">
                          <span className="cw-name">{inq.name}</span>
                          <span className="cw-meta cw-sub">
                            {inq.projectType}
                            {inq.budgetRange ? ` · ${inq.budgetRange}` : ""}
                          </span>
                        </span>
                      </span>
                      <span className="cw-cell cw-c-project" title={inq.projectType}>
                        <span className="sr-only">, </span>
                        {inq.projectType}
                      </span>
                      <span className="cw-cell cw-c-budget" title={inq.budgetRange}>
                        <span className="sr-only">, budget </span>
                        {inq.budgetRange || <NotGiven />}
                      </span>
                      <span className="cw-cell cw-c-time" title={inq.timeline}>
                        <span className="sr-only">, timeline </span>
                        {inq.timeline || <NotGiven />}
                      </span>
                      <span className="cw-status" data-tone={st.tone}>
                        <span className="sr-only">, </span>
                        {st.label}
                      </span>
                      <span className="cw-cell cw-date">
                        <span className="sr-only">, received </span>
                        {received(inq.$createdAt)}
                      </span>
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}

      <DetailDrawer
        open={!!open}
        onClose={() => setOpenId(null)}
        theme={theme}
        lead={
          open && (
            <span className="cw-avatar cw-avatar-lg" aria-hidden="true">
              {initials(open.name)}
            </span>
          )
        }
        title={open?.name}
        subtitle={open && `Brief received ${received(open.$createdAt)}`}
        footer={
          open && (
            <>
              <button
                type="button"
                className="rd-btn rd-btn-primary cw-btn"
                onClick={() => {
                  setOpenId(null);
                  if (onCreateQuote) onCreateQuote(open);
                  else setQuoteFor(open);
                }}
              >
                <LuFilePen aria-hidden="true" /> Create quote
              </button>
              <a className="rd-btn rd-btn-secondary cw-btn" href={`mailto:${open.email}`}>
                <LuMail aria-hidden="true" /> Reply
              </a>
              <button
                type="button"
                className="cw-delete"
                onClick={() => void handleDelete(open.$id)}
              >
                <LuTrash2 aria-hidden="true" /> Delete
              </button>
            </>
          )
        }
      >
        {statusEmailError && emailAlert}
        {open && (
          <BriefDetails
            inquiry={open}
            invoice={(invoicesByInquiry[open.$id] ?? [])[0]}
            onStatus={(st) => void askStatus(open, st)}
            onEditInvoice={(existing) => setInvoiceTarget({ inquiry: open, existing })}
          />
        )}
      </DetailDrawer>

      {invoiceTarget && (
        <InvoiceModal
          inquiry={invoiceTarget.inquiry}
          existingInvoice={invoiceTarget.existing}
          onClose={() => {
            setInvoiceTarget(null);
            void load();
          }}
          theme={theme}
        />
      )}
    </div>
  );
}

/** An empty cell: a dash to see, words to hear. */
function NotGiven() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">not given</span>
    </>
  );
}

function BriefDetails({
  inquiry: q,
  invoice,
  onStatus,
  onEditInvoice,
}: {
  inquiry: ProjectInquiry;
  invoice?: Invoice;
  onStatus: (s: Status) => void;
  onEditInvoice: (inv: Invoice) => void;
}) {
  const yesNo = (v?: boolean) => (v === undefined ? null : v ? "Yes" : "No");
  const facts: { icon: typeof LuLayers; label: string; value: string | null | undefined }[] = [
    { icon: LuLayers, label: "Project", value: q.projectType },
    { icon: LuClock, label: "Timeline", value: q.timeline },
    { icon: LuBanknote, label: "Budget", value: q.budgetRange },
    { icon: LuMessageCircle, label: "Prefers", value: q.preferredContact },
  ];
  const extras: { label: string; value: string | null }[] = [
    { label: "Has a logo", value: yesNo(q.hasLogo) },
    {
      label: "Needs a domain",
      value:
        q.needsDomain === undefined
          ? null
          : q.needsDomain
            ? `Yes${q.domainExtension ? `, ${q.domainExtension}` : ""}`
            : "No",
    },
    { label: "Needs hosting", value: yesNo(q.needsHosting) },
  ].filter((e) => e.value !== null);

  return (
    <>
      <StatusStepper
        status={q.status}
        received={q.$createdAt ? received(q.$createdAt) : undefined}
        onChange={onStatus}
      />

      <dl className="cw-facts">
        {facts
          .filter((f) => f.value)
          .map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.label} className="cw-fact">
                <dt>
                  <Icon aria-hidden="true" /> {f.label}
                </dt>
                <dd>{f.value}</dd>
              </div>
            );
          })}
      </dl>

      <DrawerSection icon={LuFileText} title="What they need">
        <p className="cw-desc">{q.description || "No description given."}</p>
      </DrawerSection>

      {q.features && q.features.length > 0 && (
        <DrawerSection icon={LuListChecks} title="Features">
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul className="cw-chips" role="list">
            {q.features.map((f) => (
              <li key={f} className="cw-chip">
                <LuCheck aria-hidden="true" /> {f}
              </li>
            ))}
          </ul>
        </DrawerSection>
      )}

      {extras.length > 0 && (
        <DrawerSection icon={LuLayers} title="Setup">
          <dl className="cw-extras">
            {extras.map((e) => (
              <div key={e.label}>
                <dt>{e.label}</dt>
                <dd>{e.value}</dd>
              </div>
            ))}
          </dl>
        </DrawerSection>
      )}

      {q.notes && (
        <DrawerSection icon={LuStickyNote} title="Notes">
          <p className="cw-note">{q.notes}</p>
        </DrawerSection>
      )}

      <DrawerSection icon={LuUser} title="Contact">
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
        <ul className="cw-contact" role="list">
          <li>
            <a href={`mailto:${q.email}`} className="cw-contact-link">
              <LuMail aria-hidden="true" /> {q.email}
            </a>
          </li>
          {q.phone && (
            <li>
              <a href={`tel:${q.phone.replace(/[^\d+]/g, "")}`} className="cw-contact-link">
                <LuPhone aria-hidden="true" /> {q.phone}
              </a>
            </li>
          )}
        </ul>
      </DrawerSection>

      {invoice && (
        <DrawerSection icon={LuReceipt} title="Invoice">
          <div className="cw-invoice">
            <span className="cw-invoice-no">{invoice.invoiceNumber}</span>
            <span className="cw-status" data-tone={invoice.status === "paid" ? "ok" : "warn"}>
              {invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1)}
            </span>
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-invoice-btn"
              onClick={() => onEditInvoice(invoice)}
            >
              Edit & resend
            </button>
          </div>
        </DrawerSection>
      )}
    </>
  );
}
