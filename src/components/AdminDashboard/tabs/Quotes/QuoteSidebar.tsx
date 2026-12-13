import { useLayoutEffect, useRef, useState } from "react";
import { FaCopy, FaWhatsapp, FaExternalLinkAlt, FaCheck, FaEye } from "react-icons/fa";
import { adminPreviewLink, quoteAdmin } from "@/services/api/quotes";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import { useConfirm } from "../../ConfirmContext";
import { CustomSelect } from "@/components/ui/CustomSelect";
import type { ManualMethod, QuoteDetailResponse } from "@/types/quote";
import { waLink } from "./waLink";
import QuoteClientPreview from "./QuoteClientPreview";
import { INVALID_AMOUNT } from "./PriceInput";

// The redesign's pill buttons (src/redesign/redesign.css), as everywhere else
// in the dashboard.
const btn = "rd-btn rd-btn-secondary qs-btn";
const btnPrimary = "rd-btn rd-btn-primary qs-btn";

/**
 * The quote page's sidebar: status, what the client did, the client link,
 * payment stages and the Send / Revise / Cancel actions. Every action returns
 * the updated quote, which goes back to the page through onChanged.
 */
export default function QuoteSidebar({
  data,
  onChanged,
  sendBlocked = false,
  sendBlockedReason = "unsaved",
  theme = "dark",
}: {
  data: QuoteDetailResponse;
  theme?: string;
  onChanged: (next: QuoteDetailResponse) => void;
  /** The editor beside it has unsaved changes, so Send would send the old version. */
  sendBlocked?: boolean;
  /** Why Send is blocked: unsaved edits, or a box (e.g. a price) that can't be saved yet. */
  sendBlockedReason?: "unsaved" | "invalid";
}) {
  const confirm = useConfirm();
  const id = data.quote.id;
  const [link, setLink] = useState<string | null>(data.link ?? null);
  const linkRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // "Email again" form: an optional extra address, and whether it becomes the
  // client's email from now on.
  // `openedFor` ties the form to the quote state it was opened for, so it doesn't
  // reappear with a stale address after the quote is revised and sent again.
  const [again, setAgain] = useState<{
    to: string;
    saveAddress: boolean;
    openedFor: string;
  } | null>(null);
  const againRef = useRef<HTMLInputElement>(null);
  const againButtonRef = useRef<HTMLButtonElement>(null);
  // Focus goes back to the button once it is rendered and enabled again, so it
  // never drops to <body> while a send is still finishing.
  const restoreAgainFocus = useRef(false);
  const closeAgain = () => {
    restoreAgainFocus.current = true;
    setAgain(null);
  };
  const [manual, setManual] = useState<{
    stageId: string;
    method: ManualMethod;
    note: string;
  } | null>(null);
  const manualRef = useRef<HTMLFormElement>(null);
  const manualOpener = useRef<HTMLButtonElement | null>(null);
  // Bring the form into view and put focus on its first field.
  useLayoutEffect(() => {
    if (!manual) return;
    const form = manualRef.current;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    form?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
    form?.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
    // Only when it opens or moves to another stage, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manual?.stageId]);
  // Back to the button that opened it; once the stage is paid that button is
  // gone, so the stage itself takes focus instead of <body>.
  const closeManual = () => {
    const stageId = manual?.stageId;
    setManual(null);
    requestAnimationFrame(() => {
      const opener = manualOpener.current;
      if (opener?.isConnected && !opener.disabled) opener.focus();
      else document.querySelector<HTMLElement>(`[data-stage="${stageId}"]`)?.focus();
    });
  };

  const run = async (
    action: string,
    payload: Record<string, unknown> = {},
    success?: string,
  ): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await quoteAdmin<QuoteDetailResponse>(action, { id, ...payload });
      if (result.link) setLink(result.link);
      else if (
        action === "revise" ||
        action === "cancel" ||
        (result.quote.status !== "sent" && result.quote.status !== "accepted")
      )
        setLink(null);
      let emailNote = "";
      if (action === "emailAgain") {
        const sentTo = result.emailedTo ?? [];
        const missed = result.failedTo ?? [];
        success = sentTo.length ? `Emailed to ${sentTo.join(" and ")}.` : "No email went out.";
        if (payload.saveAddress && payload.to)
          success += ` ${result.quote.clientEmail} is now the client's email.`;
        if (missed.length)
          emailNote = ` It didn't reach ${missed.join(" or ")}; copy the link below and share it yourself.`;
      } else if (result.emailed === false) {
        if (action === "send" || action === "requestStage")
          emailNote = " The email didn't send; copy the link below and share it yourself.";
        else if (action === "recordManual") emailNote = " The receipt email didn't send.";
      }
      setMessage({
        tone: emailNote ? "error" : "ok",
        text: `${success || "Done."}${emailNote}`,
      });
      onChanged(result);
      return true;
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Something went wrong." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const { quote, stages, payments } = data;
  // An accepted quote is emailed again as whatever is due now, so it needs a due stage.
  // The server refuses a sent quote past its valid-until date and an accepted
  // one with nothing due, so the button isn't offered for either.
  const canEmailAgain =
    (quote.status === "sent" && !(quote.validUntil && Date.parse(quote.validUntil) < Date.now())) ||
    (quote.status === "accepted" && stages.some((s) => s.state === "due"));
  // Includes the due stage, so a form left open doesn't reappear by itself when
  // a different stage becomes due later.
  const againKey = `${quote.status}:${quote.revision}:${stages.find((s) => s.state === "due")?.id ?? ""}`;
  const againOpen = again !== null && canEmailAgain && again.openedFor === againKey;
  useLayoutEffect(() => {
    if (restoreAgainFocus.current && !busy && !againOpen) {
      restoreAgainFocus.current = false;
      againButtonRef.current?.focus();
    }
  }, [busy, againOpen]);
  const anyPaid =
    stages.some((s) => s.state === "paid") || payments.some((p) => p.status === "success");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link ?? "");
      setMessage({ tone: "ok", text: "Link copied." });
    } catch {
      linkRef.current?.select();
      setMessage({
        tone: "error",
        text: "Couldn't copy, the link is selected; press Ctrl/Cmd+C.",
      });
    }
  };
  const money = (m: number) => formatMinor(m, quote.currency);

  return (
    <aside aria-label="Quote status and actions" className="glass-card rounded-2xl p-5 space-y-5">
      {/* The number, client, status and total are in the drawer's header and
          the totals above; this starts with what happened to the quote. */}
      <ul className="text-sm space-y-1" style={{ color: "var(--text-secondary)" }}>
        {quote.revision > 1 && <li>Revision {quote.revision}</li>}
        {quote.sentAt && (
          <li>
            Sent {formatDate(quote.sentAt)} · valid until {formatDate(quote.validUntil)}
          </li>
        )}
        {(quote.viewedAt || quote.status === "sent") && (
          <li>{quote.viewedAt ? `Viewed ${formatDate(quote.viewedAt)}` : "Not opened yet"}</li>
        )}
        {quote.acceptedName && (
          <li>
            Accepted by “{quote.acceptedName}” on {formatDate(quote.respondedAt)}
          </li>
        )}
        {quote.declineReason && <li>Declined: {quote.declineReason}</li>}
      </ul>

      <div>
        <button
          type="button"
          className={`${btn} inline-flex items-center gap-2`}
          onClick={() => setPreviewing(true)}
        >
          <FaEye aria-hidden />
          Preview as client
        </button>
        {sendBlocked && (
          <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
            The preview shows the saved version. Save to include your latest changes.
          </p>
        )}
      </div>
      {previewing && (
        <QuoteClientPreview
          id={id}
          theme={theme}
          unsaved={sendBlocked}
          onClose={() => setPreviewing(false)}
        />
      )}

      {/* Both live regions stay mounted and only their text changes, so screen
          readers announce each new message reliably. The wrappers opt out of the
          aside's space-y gap (empty, they'd add blank space); the message
          carries it instead. */}
      <div role="status" className="!mt-0">
        {message?.tone === "ok" && (
          <p
            className="mt-5 text-sm rounded-lg px-3 py-2"
            style={{ background: "var(--status-success-bg)", color: "var(--status-success-text)" }}
          >
            {message.text}
          </p>
        )}
      </div>
      <div role="alert" className="!mt-0">
        {message?.tone === "error" && (
          <p
            className="mt-5 text-sm rounded-lg px-3 py-2"
            style={{ background: "var(--status-failed-bg)", color: "var(--status-failed-text)" }}
          >
            {message.text}
          </p>
        )}
      </div>

      {link && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={linkRef}
            aria-label="Quote link"
            readOnly
            value={link}
            className="glass-input w-full min-w-0 rounded-lg px-3 py-2 text-sm font-mono"
            onFocus={(e) => e.target.select()}
          />
          <button type="button" className={btn} onClick={() => void copyLink()}>
            <FaCopy className="inline mr-1" />
            Copy
          </button>
          <a
            className={btn}
            target="_blank"
            rel="noopener noreferrer"
            href={waLink(
              quote.clientPhone,
              `Hi ${quote.clientName.split(" ")[0]}, here is your quote from OceanicCoder: ${link}`,
            )}
          >
            <FaWhatsapp className="inline mr-1" />
            {quote.clientPhone ? "Send on WhatsApp" : "WhatsApp"}
          </a>
          <a
            className={btn}
            target="_blank"
            rel="noopener noreferrer"
            href={adminPreviewLink(link)}
          >
            <FaExternalLinkAlt className="inline mr-1" />
            Preview
          </a>
        </div>
      )}

      <div>
        <h4 className="font-semibold mb-2" style={{ color: "var(--text-primary)" }}>
          Payment stages
        </h4>
        <ul className="space-y-2">
          {stages.map((s) => (
            <li
              key={s.id}
              data-stage={s.id}
              tabIndex={-1}
              className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span
                aria-hidden
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                style={
                  s.state === "paid"
                    ? { background: "var(--status-success-text)", color: "#ffffff" }
                    : s.state === "due"
                      ? { border: "1px solid var(--accent-teal)", color: "var(--accent-teal)" }
                      : { border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }
                }
              >
                {s.state === "paid" ? <FaCheck /> : s.index + 1}
              </span>
              <span className="flex-1 min-w-[10rem]" style={{ color: "var(--text-primary)" }}>
                {s.label} ({s.percent}%) <span className="font-mono">{money(s.amountMinor)}</span>
                <span className="block text-xs" style={{ color: "var(--text-secondary)" }}>
                  {s.state === "paid"
                    ? `Paid ${formatDate(s.paidAt)}${s.reference ? ` · ${s.reference}` : ""}`
                    : s.state === "due"
                      ? `Due since ${formatDate(s.dueAt)}${s.overdue ? " · overdue" : ""}`
                      : "Not requested yet"}
                </span>
              </span>
              {quote.status === "accepted" && s.index > 0 && s.state === "later" && (
                <button
                  type="button"
                  disabled={busy}
                  className={btnPrimary}
                  onClick={() =>
                    void run("requestStage", { stageId: s.id }, `${s.label} requested and emailed.`)
                  }
                >
                  Request {s.label.toLowerCase()}
                </button>
              )}
              {quote.status === "accepted" && s.state === "due" && s.index > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Resend request for ${s.label}`}
                  className={btn}
                  onClick={() =>
                    void run("requestStage", { stageId: s.id }, "Reminder sent with a fresh link.")
                  }
                >
                  Resend request
                </button>
              )}
              {quote.status === "accepted" && s.state !== "paid" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Record payment for ${s.label}`}
                  className={btn}
                  aria-expanded={manual?.stageId === s.id}
                  onClick={(e) => {
                    manualOpener.current = e.currentTarget;
                    setManual({ stageId: s.id, method: "bank", note: "" });
                  }}
                >
                  Record payment
                </button>
              )}
              {/* Opens under the stage it's for, not at the foot of the column. */}
              {manual?.stageId === s.id && (
                <form
                  ref={manualRef}
                  aria-label={`Record a payment for ${s.label}`}
                  className="qs-manual rounded-xl border p-4 space-y-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (busy) return;
                    void run("recordManual", manual, "Payment recorded and receipt emailed.").then(
                      (ok) => {
                        if (ok) closeManual();
                      },
                    );
                  }}
                >
                  <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    Record a payment received outside Paystack (amount is fixed to the stage amount)
                  </p>
                  <CustomSelect
                    value={manual.method}
                    onChange={(value) => setManual({ ...manual, method: value as ManualMethod })}
                    options={[
                      { value: "bank", label: "Bank transfer" },
                      { value: "momo", label: "Mobile Money (direct)" },
                      { value: "cash", label: "Cash" },
                    ]}
                    theme={theme === "light" ? "light" : "dark"}
                    ariaLabel="Method"
                  />
                  <input
                    aria-label="Note"
                    placeholder="Note, e.g. bank reference"
                    maxLength={300}
                    value={manual.note}
                    onChange={(e) => setManual({ ...manual, note: e.target.value })}
                    className="glass-input w-full rounded-lg px-3 py-2"
                  />
                  <div className="flex gap-2">
                    {/* aria-disabled, not disabled: disabling the focused button
                        would drop focus to <body> while the payment saves. */}
                    <button
                      type="submit"
                      aria-disabled={busy}
                      className={`${btnPrimary} aria-disabled:opacity-50`}
                    >
                      Record payment
                    </button>
                    <button type="button" className={btn} onClick={closeManual}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      </div>

      {data.maintenance && (
        <div
          className="rounded-xl border p-3 space-y-2"
          style={{ borderColor: "var(--border-subtle)" }}
          data-testid="maintenance-offer"
        >
          <p className="text-sm" style={{ color: "var(--text-primary)" }}>
            Maintenance offer:{" "}
            {data.maintenance.sentAt
              ? `sent ${formatDate(data.maintenance.sentAt)}`
              : data.maintenance.dueAt
                ? `due ${formatDate(data.maintenance.dueAt)}`
                : "not scheduled"}
          </p>
          {!data.maintenance.sentAt && (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              It emails the client the plans a week before the free period ends. Send it now if you
              want to.
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            className={btn}
            onClick={async () => {
              const resend = Boolean(data.maintenance?.sentAt);
              if (
                await confirm({
                  message: resend
                    ? "Send the maintenance offer again?"
                    : "Send the maintenance offer?",
                  description: `${quote.clientName} gets an email with the maintenance plans${
                    quote.clientEmail ? ` at ${quote.clientEmail}` : ""
                  }.`,
                  confirmLabel: resend ? "Send again" : "Send",
                  variant: "success",
                })
              )
                void run(
                  "sendMaintenanceOffer",
                  resend ? { resend: true } : {},
                  "Maintenance offer emailed.",
                );
            }}
          >
            {data.maintenance.sentAt ? "Send again" : "Send maintenance offer"}
          </button>
        </div>
      )}

      {again && againOpen && (
        <form
          id="quote-email-again"
          className="rounded-xl border p-4 space-y-3"
          style={{ borderColor: "var(--border-subtle)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            void run("emailAgain", { to: again.to.trim(), saveAddress: again.saveAddress }).then(
              (ok) => {
                if (ok) closeAgain();
                else againRef.current?.focus();
              },
            );
          }}
        >
          <p className="text-sm" style={{ color: "var(--text-primary)" }}>
            {quote.status === "accepted"
              ? "Sends what's due now (the deposit or the next invoice)"
              : "Sends the quote"}{" "}
            to {quote.clientEmail || "the client"} with a fresh link. The link they have now stops
            working.
          </p>
          <p
            id="quote-email-again-code-note"
            className="text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            While quote access codes are on, only the client&apos;s own email opens the quote
            straight away. Anyone else you add sees a code screen, and the code goes to the
            client&apos;s address (the new one, if you save it).
          </p>
          <label className="block text-sm" style={{ color: "var(--text-secondary)" }}>
            Also send to (optional)
            <input
              ref={againRef}
              type="email"
              aria-describedby="quote-email-again-code-note"
              placeholder="another@example.com"
              maxLength={254}
              value={again.to}
              onChange={(e) =>
                setAgain({
                  ...again,
                  to: e.target.value,
                  saveAddress: e.target.value.trim() ? again.saveAddress : false,
                })
              }
              className="glass-input mt-1 w-full rounded-lg px-3 py-2"
            />
          </label>
          <label
            className="flex items-center gap-2 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            <input
              type="checkbox"
              checked={again.saveAddress}
              disabled={!again.to.trim()}
              aria-describedby={again.to.trim() ? undefined : "quote-email-again-hint"}
              onChange={(e) => setAgain({ ...again, saveAddress: e.target.checked })}
            />
            Use this address from now on (payment requests and other emails go there)
          </label>
          {!again.to.trim() && (
            <p
              id="quote-email-again-hint"
              className="text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              Enter an address above to save it.
            </p>
          )}
          <div className="flex gap-2">
            {/* aria-disabled, not disabled: disabling the focused button would
                drop keyboard focus to <body> while the email sends. */}
            <button
              type="submit"
              aria-disabled={busy}
              className={`${btnPrimary} aria-disabled:opacity-50`}
            >
              Send email
            </button>
            {/* Inert while sending: the email can't be stopped, and closing the
                form then would leave focus nowhere until the send finished. */}
            <button
              type="button"
              aria-disabled={busy}
              className={`${btn} aria-disabled:opacity-50`}
              onClick={() => {
                if (!busy) closeAgain();
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {payments.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm" style={{ color: "var(--text-secondary)" }}>
            Payment attempts ({payments.length})
          </summary>
          <ul
            className="mt-2 text-xs font-mono space-y-1"
            style={{ color: "var(--text-secondary)" }}
          >
            {payments.map((p) => (
              <li key={p.id}>
                {p.reference} · {p.stageId} · {p.method} · {p.status}
                {p.note ? ` · ${p.note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div
        className="flex flex-wrap gap-2 border-t pt-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {quote.status === "draft" && (
          <>
            <button
              type="button"
              disabled={busy || sendBlocked}
              className={btnPrimary}
              aria-describedby={sendBlocked ? "quote-send-blocked" : undefined}
              onClick={() => void run("send", {}, "Quote sent to the client.")}
            >
              Send to client
            </button>
            {sendBlocked && (
              <p
                id="quote-send-blocked"
                className="w-full text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                {sendBlockedReason === "invalid"
                  ? `${INVALID_AMOUNT} Fix the amount in red, then save.`
                  : "Save your changes first, so the client gets this version."}
              </p>
            )}
          </>
        )}
        {canEmailAgain && (
          <button
            ref={againButtonRef}
            type="button"
            disabled={busy}
            className={btn}
            aria-expanded={againOpen}
            aria-controls="quote-email-again"
            onClick={() => {
              if (againOpen) return closeAgain();
              setAgain({ to: "", saveAddress: false, openedFor: againKey });
              requestAnimationFrame(() => againRef.current?.focus());
            }}
          >
            Email again
          </button>
        )}
        {(quote.status === "sent" || quote.status === "accepted") && (
          <button
            type="button"
            disabled={busy}
            className={btn}
            onClick={async () => {
              if (
                await confirm({
                  message: "Make a new link?",
                  description:
                    "The link the client has now will stop working, and browsers opened to this quote's receipts are signed out.",
                  confirmLabel: "New link",
                })
              )
                void run("rotate", {}, "New link ready. The old one no longer works.");
            }}
          >
            New link
          </button>
        )}
        {["sent", "declined", "expired"].includes(quote.status) && (
          <button
            type="button"
            disabled={busy}
            className={btn}
            onClick={async () => {
              if (
                await confirm({
                  message: "Revise this quote?",
                  description:
                    "It goes back to draft and the client's link stops working until you send it again.",
                  confirmLabel: "Revise",
                })
              )
                void run("revise", {}, "Back to draft. Edit it, then send again.");
            }}
          >
            Revise
          </button>
        )}
        {["draft", "sent", "accepted"].includes(quote.status) && !anyPaid && (
          <button
            type="button"
            disabled={busy}
            className={btn}
            style={{ color: "var(--status-failed-text)" }}
            onClick={async () => {
              if (
                await confirm({
                  message: "Cancel this quote?",
                  description: "The client's link stops working. This can't be undone.",
                  confirmLabel: "Cancel quote",
                  variant: "danger",
                })
              )
                void run("cancel", {}, "Quote cancelled.");
            }}
          >
            Cancel quote
          </button>
        )}
      </div>
    </aside>
  );
}
