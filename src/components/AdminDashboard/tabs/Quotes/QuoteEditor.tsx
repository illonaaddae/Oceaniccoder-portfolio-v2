import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import {
  FaArrowLeft,
  FaArrowRight,
  FaCheck,
  FaCopy,
  FaExternalLinkAlt,
  FaPaperPlane,
  FaWhatsapp,
} from "react-icons/fa";
import { adminPreviewLink, quoteAdmin, QuoteApiError } from "@/services/api/quotes";
import {
  computeTotals,
  formatMinor,
  quoteToDraft,
  scheduleError,
  stageAmounts,
} from "@/utils/quoteMath";
import {
  ClientStep,
  ContentStep,
  ExtrasStep,
  ItemsStep,
  StagesStep,
  TermsStep,
  ReviewStep,
  type StepProps,
} from "./editorSteps";
import { waLink } from "./waLink";
import {
  backupKey,
  clearBackup,
  readBackup,
  sweepExpiredBackups,
  writeBackup,
  type DraftBackup,
} from "./draftBackup";
import "../shared/listPage.css";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import type { QuoteDetailResponse, QuoteDraft } from "@/types/quote";

const STEPS: {
  label: string;
  hint: string;
  Component: (p: StepProps) => JSX.Element;
  fields: string[];
}[] = [
  {
    label: "Client",
    hint: "Who it's for",
    Component: ClientStep,
    fields: ["clientName", "clientEmail", "clientPhone", "clientCompany", "currency"],
  },
  {
    label: "Page content",
    hint: "What you'll build",
    Component: ContentStep,
    fields: ["title", "highlights", "overview", "scope", "timeline"],
  },
  {
    label: "Line items",
    hint: "What it costs",
    Component: ItemsStep,
    fields: ["items", "discountMinor", "discountLabel"],
  },
  { label: "Payment stages", hint: "When they pay", Component: StagesStep, fields: ["schedule"] },
  {
    label: "Extras",
    hint: "Running costs, Phase 2",
    Component: ExtrasStep,
    fields: [
      "runningCosts",
      "maintenance",
      "exclusions",
      "assumptions",
      "nextSteps",
      "optionalTitle",
      "optionalItems",
      "needs",
      "extras",
    ],
  },
  {
    label: "Terms",
    hint: "The small print",
    Component: TermsStep,
    fields: ["terms", "notes", "validDays"],
  },
  { label: "Review", hint: "Check and send", Component: ReviewStep, fields: [] },
];
const STAGES_STEP = 3;
const LAST = STEPS.length - 1;

// The redesign's pill buttons (src/redesign/redesign.css).
const primaryBtn = "rd-btn rd-btn-primary qs-btn";
const quietBtn = "rd-btn rd-btn-secondary qs-btn";

const noop = () => {};

/** Same quote content, ignoring the row ids a fresh draft makes up. */
const sameContent = (a: Partial<QuoteDraft> | undefined, b: Partial<QuoteDraft> | undefined) => {
  const plain = (d: Partial<QuoteDraft> | undefined) =>
    JSON.stringify(quoteToDraft(d), (k, v: unknown) => (k === "id" ? undefined : v));
  return plain(a) === plain(b);
};

const backupTime = (at: number) =>
  new Date(at).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Quote builder: step rail, form on the left, live summary on the right.
 * `embedded` drops the page title, close link and summary so it can sit on a
 * quote's own page, which shows those itself. `readOnly` walks the same steps
 * (minus Review) with every control disabled and only Back/Next, for quotes
 * that are no longer drafts.
 */
export default function QuoteEditor({
  theme,
  quoteId,
  initial,
  onClose,
  onSaved,
  embedded = false,
  readOnly = false,
  onChange,
  onSent,
  link,
}: {
  theme: string;
  quoteId?: string;
  initial?: Partial<QuoteDraft>;
  onClose: () => void;
  onSaved: (id: string) => void;
  embedded?: boolean;
  readOnly?: boolean;
  /**
   * Called with the live draft, whether it has unsaved changes, and whether a
   * box holds input that can't be saved (e.g. a price that isn't a number).
   */
  onChange?: (draft: QuoteDraft, dirty: boolean, invalid: boolean) => void;
  /** Called once "Save and send" has sent the quote, while the sent panel shows. */
  onSent?: (id: string) => void;
  /** The client link the page holds now; replaces the sent link after "New link". */
  link?: string | null;
}) {
  const confirm = useConfirmOrNative();
  const [draft, setDraftState] = useState<QuoteDraft>(() => quoteToDraft(initial));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedId, setSavedId] = useState<string | undefined>(quoteId);
  const [sent, setSent] = useState<{ id: string; link?: string; emailed?: boolean } | null>(null);
  // The link that was copied, so "Copied" turns back to "Copy link" by itself
  // when the link changes.
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const topRef = useRef<HTMLDivElement>(null);
  // Saves run one at a time against the latest draft and id. `revision` counts
  // edits, so a save only clears "unsaved" if nothing changed while it ran.
  const draftRef = useRef(draft);
  const savedIdRef = useRef(savedId);
  const revision = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Unsaved work is copied to this browser as you type, so a reload doesn't
  // lose it. A copy left by an earlier visit is offered back, not applied.
  const backupSlot = backupKey(quoteId);
  const dirtyRef = useRef(false);
  const [restorable, setRestorable] = useState<DraftBackup | null>(() => {
    if (readOnly) return null;
    sweepExpiredBackups();
    const found = readBackup(backupSlot);
    if (!found) return null;
    if (sameContent(found.draft, initial)) {
      clearBackup(backupSlot);
      return null;
    }
    return found;
  });

  const onValidity = useCallback((id: string, ok: boolean) => {
    setInvalid((prev) => {
      if (prev.has(id) === !ok) return prev;
      const next = new Set(prev);
      if (ok) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Each step starts at the top, not wherever the last one ended. Only a real
  // change of step scrolls (not the first render, nor an effect run twice), so
  // opening a quote never jumps past what's above the editor.
  const shownKey = useRef(`${step}|${!!sent}`);
  useEffect(() => {
    const key = `${step}|${!!sent}`;
    if (key === shownKey.current) return;
    shownKey.current = key;
    topRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [step, sent]);

  const setDraft = (next: QuoteDraft) => {
    draftRef.current = next;
    revision.current += 1;
    setDraftState(next);
    setDirty(true);
    dirtyRef.current = true;
    // Server errors describe the old values; clear them once the user edits.
    setErrors({});
  };
  const hasInvalidInput =
    invalid.size > 0 ||
    draft.items.some((it) => !(it.qty > 0)) ||
    draft.optionalItems.some((it) => !(it.qty > 0));

  useEffect(() => {
    onChange?.(draft, dirty, hasInvalidInput);
  }, [onChange, draft, dirty, hasInvalidInput]);

  // While an earlier copy is on offer, it stays as it is until you choose.
  const holdRef = useRef(restorable !== null);
  useEffect(() => {
    holdRef.current = restorable !== null;
  }, [restorable]);
  useEffect(() => {
    if (readOnly || !dirty || restorable) return;
    const t = setTimeout(() => {
      if (!dirtyRef.current) return;
      writeBackup(backupSlot, { draft, savedId: savedIdRef.current, at: Date.now() });
    }, 400);
    return () => clearTimeout(t);
  }, [readOnly, dirty, draft, backupSlot, restorable]);

  // A reload inside the 400ms wait still keeps the latest typing, and the
  // browser asks before leaving a page with unsaved work.
  useEffect(() => {
    if (readOnly) return;
    const flush = () => {
      if (!dirtyRef.current || holdRef.current) return;
      writeBackup(backupSlot, {
        draft: draftRef.current,
        savedId: savedIdRef.current,
        at: Date.now(),
      });
    };
    const warn = (e: Event) => {
      if (!dirtyRef.current) return;
      flush();
      // Current browsers show their "Leave site?" prompt for this.
      e.preventDefault();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", warn);
    };
  }, [readOnly, backupSlot]);

  const focusSteps = () =>
    topRef.current?.querySelector<HTMLElement>(".qe-steps [aria-current='step']")?.focus();
  const restore = async () => {
    if (!restorable) return;
    // Typed since opening: restoring would replace it.
    if (dirtyRef.current && !(await confirm(DISCARD))) return;
    if (restorable.savedId && !savedIdRef.current) {
      savedIdRef.current = restorable.savedId;
      setSavedId(restorable.savedId);
    }
    setDraft(quoteToDraft(restorable.draft));
    setRestorable(null);
    requestAnimationFrame(focusSteps);
  };
  const dropRestorable = () => {
    // Once you've typed, the stored copy is your new work, not the old one.
    if (!dirtyRef.current) clearBackup(backupSlot);
    setRestorable(null);
    requestAnimationFrame(focusSteps);
  };

  // After "New link" the page passes the fresh link; the old one is dead.
  const shownLink = link || sent?.link;
  // A sent quote is viewed step by step too, without the Review (send) step.
  const steps = readOnly ? STEPS.slice(0, LAST) : STEPS;
  const lastStep = steps.length - 1;
  const { Component } = steps[Math.min(step, lastStep)];
  const blocked =
    !readOnly &&
    (hasInvalidInput || (step === STAGES_STEP && scheduleError(draft.schedule) !== null));
  const hasError = (fields: string[]) =>
    fields.some((f) => Object.keys(errors).some((k) => k === f || k.startsWith(`${f}.`)));

  /**
   * Creates or updates the draft; returns its id, or null after showing what
   * went wrong. Calls queue behind each other, so a second save never races
   * the first (and never creates the quote twice).
   */
  const persist = (): Promise<string | null> => {
    const run = queue.current.then(persistNow);
    queue.current = run;
    return run;
  };

  const persistNow = async (): Promise<string | null> => {
    const sentRevision = revision.current;
    const id = savedIdRef.current;
    const body = draftRef.current;
    try {
      const result = id
        ? await quoteAdmin<QuoteDetailResponse>("save", { id, draft: body })
        : await quoteAdmin<QuoteDetailResponse>("create", { draft: body });
      savedIdRef.current = result.quote.id;
      setSavedId(result.quote.id);
      if (revision.current !== sentRevision && !holdRef.current) {
        // Still unsaved typing: its copy now knows the quote exists, so a
        // restore after a reload saves to it instead of making a second one.
        writeBackup(backupSlot, {
          draft: draftRef.current,
          savedId: result.quote.id,
          at: Date.now(),
        });
      }
      // Edits made while this save ran are not in it, so they stay unsaved.
      if (revision.current === sentRevision) {
        setDirty(false);
        dirtyRef.current = false;
        clearBackup(backupSlot);
      }
      return result.quote.id;
    } catch (err) {
      if (err instanceof QuoteApiError && err.fields) {
        setErrors(err.fields);
        const at = STEPS.findIndex((s) =>
          s.fields.some((f) =>
            Object.keys(err.fields || {}).some((k) => k === f || k.startsWith(`${f}.`)),
          ),
        );
        if (at >= 0) setStep(at);
      }
      setMessage(err instanceof Error ? err.message : "Couldn't save the quote.");
      return null;
    }
  };

  const save = async () => {
    if (hasInvalidInput) return;
    setBusy("save");
    setMessage(null);
    const id = await persist();
    setBusy(null);
    if (id) onSaved(id);
  };

  const saveAndSend = async () => {
    if (hasInvalidInput) return;
    setBusy("send");
    setMessage(null);
    const id = await persist();
    if (!id) {
      setBusy(null);
      return;
    }
    try {
      const result = await quoteAdmin<QuoteDetailResponse>("send", { id });
      setSent({ id, link: result.link, emailed: result.emailed });
      onSent?.(id);
    } catch (err) {
      setMessage(
        `Saved as a draft, but it didn't send: ${err instanceof Error ? err.message : "unknown error"}`,
      );
    } finally {
      setBusy(null);
    }
  };

  const close = async () => {
    if (dirty && !(await confirm(DISCARD))) return;
    if (dirty) clearBackup(backupSlot);
    if (savedId && savedId !== quoteId) onSaved(savedId);
    else onClose();
  };

  const firstName = draft.clientName.trim().split(/\s+/)[0] || "there";
  const shareText = shownLink
    ? `Hi ${firstName}, here is your quote from OceanicCoder: ${shownLink}`
    : "";

  return (
    <div ref={topRef} className="space-y-6 scroll-mt-24">
      {!embedded && (
        <div>
          <button
            type="button"
            onClick={() => void close()}
            className="mb-3 inline-flex min-h-10 items-center gap-2 text-sm font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            <FaArrowLeft aria-hidden /> All quotes
          </button>
          <h2 className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
            {quoteId ? "Edit quote" : "New quote"}
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {draft.title || "Fill in each step, then send it from Review."}
          </p>
        </div>
      )}

      {restorable && !sent && (
        <div className="lp-banner qe-restore" role="region" aria-label="Unsaved work">
          <p>
            You have unsaved work on this quote from {backupTime(restorable.at)}
            {restorable.draft.clientName ? ` (${restorable.draft.clientName})` : ""}.
          </p>
          <div className="qe-restore-actions">
            <button type="button" onClick={() => void restore()} className={primaryBtn}>
              Restore it
            </button>
            <button type="button" onClick={dropRestorable} className={quietBtn}>
              Discard
            </button>
          </div>
        </div>
      )}

      {!sent && (
        <nav aria-label="Quote steps" className="qe-steps">
          <ol>
            {steps.map((s, i) => {
              const on = i === step;
              const done = i < step;
              const bad = hasError(s.fields);
              return (
                <li
                  key={s.label}
                  data-on={on || undefined}
                  data-done={done || undefined}
                  data-bad={bad || undefined}
                >
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    aria-current={on ? "step" : undefined}
                    aria-label={`${i + 1}. ${s.label}${bad ? " (has errors)" : done ? ", done" : ""}`}
                    title={s.hint}
                  >
                    <span className="qe-dot" aria-hidden="true">
                      {bad ? "!" : done ? <FaCheck /> : i + 1}
                    </span>
                    <span className="qe-label" aria-hidden="true">
                      {s.label}
                      {bad && <span className="qe-bad"> •</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="qe-now" aria-hidden="true">
            Step {step + 1} of {steps.length} · {steps[step].label}
            {steps.some((x) => hasError(x.fields)) && " · some steps need fixing"}
          </p>
        </nav>
      )}

      <div
        className={
          embedded ? "min-w-0" : "grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]"
        }
      >
        <div className="min-w-0">
          {sent ? (
            <SentPanel
              sent={{ ...sent, link: shownLink }}
              draft={draft}
              shareText={shareText}
              copied={!!shownLink && copiedLink === shownLink}
              onCopy={async () => {
                const copying = shownLink ?? "";
                try {
                  await navigator.clipboard.writeText(copying);
                  setCopiedLink(copying);
                } catch {
                  setCopiedLink(null);
                }
              }}
              onDone={() => onSaved(sent.id)}
            />
          ) : (
            <section aria-labelledby="quote-step-title" className="glass-card rounded-2xl">
              <div className="p-5 sm:p-6">
                <h3
                  id="quote-step-title"
                  className="text-lg font-bold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {steps[step].label}
                </h3>
                <p className="qe-hint">{steps[step].hint}</p>
                {readOnly ? (
                  // Disabled controls are dimmed so a sent quote reads as view-only.
                  <fieldset
                    disabled
                    aria-label="Quote content (view only)"
                    className="min-w-0 [&_input:disabled]:cursor-default [&_input:disabled]:opacity-70 [&_textarea:disabled]:cursor-default [&_textarea:disabled]:opacity-70 [&_button:disabled]:cursor-default [&_button:disabled]:opacity-60"
                  >
                    <Component draft={draft} setDraft={noop} errors={{}} theme={theme} />
                  </fieldset>
                ) : (
                  <Component
                    draft={draft}
                    setDraft={setDraft}
                    errors={errors}
                    onValidity={onValidity}
                    theme={theme}
                  />
                )}
                {message && (
                  <p
                    role="alert"
                    className="mt-4 text-sm"
                    style={{ color: "var(--status-failed-text)" }}
                  >
                    {message}
                  </p>
                )}
              </div>
              <div
                className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t px-5 py-3 sm:px-6"
                style={{ borderColor: "var(--border-subtle)", background: "inherit" }}
              >
                <div>
                  {step > 0 && (
                    <button type="button" onClick={() => setStep(step - 1)} className={quietBtn}>
                      <FaArrowLeft aria-hidden /> Back
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!readOnly && (
                    <button
                      type="button"
                      disabled={busy !== null || hasInvalidInput}
                      onClick={() => void save()}
                      className={quietBtn}
                    >
                      {busy === "save" ? "Saving…" : "Save draft"}
                    </button>
                  )}
                  {step < lastStep ? (
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => setStep(step + 1)}
                      className={primaryBtn}
                    >
                      Next <FaArrowRight aria-hidden />
                    </button>
                  ) : readOnly ? null : (
                    <button
                      type="button"
                      disabled={busy !== null || hasInvalidInput}
                      onClick={() => void saveAndSend()}
                      className={primaryBtn}
                    >
                      <FaPaperPlane aria-hidden /> {busy === "send" ? "Sending…" : "Save and send"}
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
        {!embedded && <Summary draft={draft} />}
      </div>
    </div>
  );
}

/** Live totals and stage amounts for a draft. */
export function Summary({ draft, sticky = true }: { draft: QuoteDraft; sticky?: boolean }) {
  const totals = computeTotals(draft.items, draft.discountMinor);
  const stages = stageAmounts(totals.totalMinor, draft.schedule);
  const optionalMinor = computeTotals(draft.optionalItems).subtotalMinor;
  const money = (m: number) => formatMinor(m, draft.currency);
  const row = "flex min-w-0 justify-between gap-3";
  return (
    <aside
      aria-label="Quote summary"
      className={sticky ? "min-w-0 xl:sticky xl:top-24 xl:self-start" : "min-w-0"}
    >
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="border-b p-5" style={{ borderColor: "var(--border-subtle)" }}>
          <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
            {draft.clientName || "No client yet"}
          </p>
          {draft.clientEmail && (
            <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {draft.clientEmail}
            </p>
          )}
          <p className="mt-3 text-sm" style={{ color: "var(--text-secondary)" }}>
            Total
          </p>
          <p
            className="text-3xl font-bold tabular-nums tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            {money(totals.totalMinor)}
          </p>
        </div>
        <dl className="grid gap-2 p-5 text-sm">
          <div className={row}>
            <dt style={{ color: "var(--text-secondary)" }}>Subtotal</dt>
            <dd className="font-mono" style={{ color: "var(--text-primary)" }}>
              {money(totals.subtotalMinor)}
            </dd>
          </div>
          {draft.discountMinor > 0 && (
            <div className={row}>
              <dt style={{ color: "var(--text-secondary)" }}>Discount</dt>
              <dd className="font-mono" style={{ color: "var(--text-primary)" }}>
                −{money(draft.discountMinor)}
              </dd>
            </div>
          )}
          <div className="border-t pt-2 mt-1" style={{ borderColor: "var(--border-subtle)" }} />
          {stages.map((s, i) => (
            <div key={draft.schedule[i]?.id ?? i} className={row}>
              <dt className="min-w-0 truncate" style={{ color: "var(--text-secondary)" }}>
                {s.percent}% · {s.label || `Stage ${i + 1}`}
              </dt>
              <dd className="shrink-0 font-mono" style={{ color: "var(--text-primary)" }}>
                {money(s.amountMinor)}
              </dd>
            </div>
          ))}
          {optionalMinor > 0 && (
            <div className={row}>
              <dt style={{ color: "var(--text-secondary)" }}>Optional extras (not in total)</dt>
              <dd className="shrink-0 font-mono" style={{ color: "var(--text-primary)" }}>
                {money(optionalMinor)}
              </dd>
            </div>
          )}
          <div className={`${row} pt-1`}>
            <dt style={{ color: "var(--text-secondary)" }}>Valid for</dt>
            <dd style={{ color: "var(--text-primary)" }}>{draft.validDays} days</dd>
          </div>
        </dl>
      </div>
    </aside>
  );
}

function SentPanel({
  sent,
  draft,
  shareText,
  copied,
  onCopy,
  onDone,
}: {
  sent: { id: string; link?: string; emailed?: boolean };
  draft: QuoteDraft;
  shareText: string;
  copied: boolean;
  onCopy: () => void;
  onDone: () => void;
}) {
  return (
    <section
      aria-labelledby="quote-sent-title"
      className="glass-card rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <h3
        id="quote-sent-title"
        className="text-lg font-bold"
        style={{ color: "var(--text-primary)" }}
      >
        Quote sent
      </h3>
      <p role="status" className="text-sm" style={{ color: "var(--text-secondary)" }}>
        {sent.emailed === false
          ? `The email to ${draft.clientEmail} didn't go out. Share the link below yourself.`
          : `${draft.clientName || "Your client"} has an email with the link. Send it on WhatsApp too.`}
      </p>
      {sent.link && (
        <>
          <input
            aria-label="Quote link"
            readOnly
            value={sent.link}
            onFocus={(e) => e.target.select()}
            className="dash-field"
            data-mono=""
          />
          <div className="flex flex-wrap gap-2">
            <a
              href={waLink(draft.clientPhone, shareText)}
              target="_blank"
              rel="noopener noreferrer"
              className={primaryBtn}
            >
              <FaWhatsapp aria-hidden />
              {draft.clientPhone ? "Send on WhatsApp" : "Share on WhatsApp"}
            </a>
            <button type="button" onClick={onCopy} className={quietBtn}>
              {copied ? <FaCheck aria-hidden /> : <FaCopy aria-hidden />}
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              href={adminPreviewLink(sent.link)}
              target="_blank"
              rel="noopener noreferrer"
              className={quietBtn}
            >
              <FaExternalLinkAlt aria-hidden /> Open as the client sees it
            </a>
          </div>
        </>
      )}
      <div className="border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
        <button type="button" onClick={onDone} className={quietBtn}>
          Done
        </button>
      </div>
    </section>
  );
}
