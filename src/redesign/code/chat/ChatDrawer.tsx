/* global HTMLOListElement, Node, PointerEvent */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { LuArrowUp, LuArrowUpRight, LuInfo, LuTrash2, LuX } from "react-icons/lu";
import TurnstileSlot from "@/components/TurnstileSlot";
import { useTurnstile } from "@/hooks/useTurnstile";
import Portrait, { PORTRAIT_SRC } from "./Portrait";
import { useChat, type ChatSource, type ChatTurn } from "./useChat";
import { useTypedText } from "./useTypedText";
import "./chat.css";
import { sitePath } from "../../base";

/**
 * The site assistant: a `>_ Ask about Illona` pill that opens a console
 * drawer from the right. Mounted once in CodeLayout, so the conversation
 * survives page changes. Non-modal beside the page on wide screens; up to
 * 1024px it is modal (on phones a full-screen sheet), since there the 460px
 * drawer would hide much of the page that focus could move to. While modal,
 * a tap on the page beside it, or a page change, closes it. Answers are
 * plain text, never HTML.
 */

/** Up to here the drawer is modal: aria-modal, Tab wraps, the page is locked. */
const MODAL = "(max-width: 1024px)";
const REDUCED = "(prefers-reduced-motion: reduce)";
const MAX_QUESTION = 1000;
const HELLO = "Say hello";
const CHIPS = ["What's your stack?", "Walk me through a project", "How do I reach you?"];
const INFO = "Ask about my projects, stack or experience. Answers can be wrong.";
const THINKING = "Thinking…";
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = typeof window !== "undefined" ? window.matchMedia?.(query) : undefined;
      list?.addEventListener?.("change", onChange);
      return () => list?.removeEventListener?.("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(query).matches === true,
    () => false,
  );
}

/** Blank lines split paragraphs; single line breaks stay (CSS pre-line). */
const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

function Sources({ sources, onNavigate }: { sources: ChatSource[]; onNavigate: () => void }) {
  if (sources.length === 0) return null;
  return (
    <ul className="c-chat-src">
      {sources.map((s) => (
        <li key={s.id}>
          <Link to={sitePath(s.path)} onClick={onNavigate}>
            <span className="mono">{s.kind}</span> <u>{s.label}</u>
            <LuArrowUpRight aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Answer({
  turn,
  typing,
  onNavigate,
}: {
  turn: ChatTurn;
  typing: boolean;
  onNavigate: () => void;
}) {
  const { shown, done } = useTypedText(turn.answer ?? "", typing);
  return (
    <li className="c-chat-line c-chat-line-out">
      <span className="c-chat-chev mono" aria-hidden="true">
        &lt;·
      </span>
      {/* While it types, screen readers get the whole answer once from the
          live region instead of letter by letter. */}
      <div className="c-chat-answer" aria-hidden={done ? undefined : true}>
        {paragraphs(shown).map((p, i) => (
          // eslint-disable-next-line react/no-array-index-key -- the text grows as it types; order never changes
          <p key={i}>{p}</p>
        ))}
        {done && <Sources sources={turn.sources ?? []} onNavigate={onNavigate} />}
      </div>
    </li>
  );
}

function ErrorLine({
  turn,
  onNavigate,
  onRetry,
}: {
  turn: ChatTurn;
  onNavigate: () => void;
  /** Absent while a question is waiting, and for the daily limit (retrying can't help). */
  onRetry?: () => void;
}) {
  const error = turn.error;
  if (!error) return null;
  const hello = error.kind === "daily" || error.kind === "down";
  const helloLink = (
    <Link to={sitePath("hello")} className="c-chat-hello" onClick={onNavigate}>
      {HELLO}
    </Link>
  );
  // The server's daily message already names Say hello: link those words.
  const at = hello ? error.message.indexOf(HELLO) : -1;
  return (
    <li className="c-chat-line c-chat-line-info mono">
      <LuInfo aria-hidden="true" />
      <div className="c-chat-error">
        <span>
          {at >= 0 ? (
            <>
              {error.message.slice(0, at)}
              {helloLink}
              {error.message.slice(at + HELLO.length)}
            </>
          ) : (
            <>
              {error.message}
              {hello && <> {helloLink}</>}
            </>
          )}
        </span>
        {onRetry && (
          <button
            type="button"
            className="rd-btn rd-btn-secondary c-chat-retry"
            aria-label={`Try again: ${turn.question}`}
            onClick={onRetry}
          >
            Try again
          </button>
        )}
      </div>
    </li>
  );
}

/** Whether an icon button's tooltip is showing: keyboard focus, or a pointer over it. */
function tipShown(button: Element): boolean {
  try {
    return button.matches(":focus-visible") || button.matches(":hover");
  } catch {
    // A browser that can't match :focus-visible: focus alone shows it.
    return button === document.activeElement;
  }
}

/**
 * Escape hides a showing tooltip first, and only that (WCAG 1.4.13): true
 * when it did. The tooltip comes back once focus or the pointer leaves.
 */
function dismissTip(dialog: HTMLElement | null): boolean {
  const buttons = Array.from(dialog?.querySelectorAll<HTMLElement>(".c-chat-icon") ?? []);
  const shown = buttons.find((b) => !b.hasAttribute("data-tip-off") && tipShown(b));
  if (!shown) return false;
  shown.setAttribute("data-tip-off", "");
  return true;
}

const showTipAgain = (e: { currentTarget: HTMLElement }) =>
  e.currentTarget.removeAttribute("data-tip-off");

/** An icon button with a visible tooltip on hover and keyboard focus. */
function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="c-chat-icon"
      aria-label={label}
      onClick={onClick}
      onBlur={showTipAgain}
      onPointerLeave={showTipAgain}
    >
      {children}
      <span className="c-chat-tip" aria-hidden="true">
        {label}
      </span>
    </button>
  );
}

/** The line kept as room under the newest question fills the log's height
 *  less that question's, so the question can sit at the top. An error line
 *  keeps its own size (stretched, its tint would fill the log and push Try
 *  again to the bottom): the room goes under it as plain space instead. */
function sizeRoom(log: HTMLElement) {
  const room = log.querySelector<HTMLElement>("[data-room]");
  const question = room?.previousElementSibling;
  if (!room || !(question instanceof HTMLElement)) return;
  const free = Math.max(0, log.clientHeight - question.offsetHeight);
  if (room.classList.contains("c-chat-line-info")) {
    room.style.minHeight = "";
    room.style.marginBottom = `${Math.max(0, free - room.offsetHeight)}px`;
  } else {
    room.style.marginBottom = "";
    room.style.minHeight = `${free}px`;
  }
}

/** closed: launcher only. open: the drawer. closing: the drawer slides out
 *  while the launcher fades back in, then it unmounts. */
type Phase = "closed" | "open" | "closing";

let portraitWarm = false;
/** Fetch the portrait before the first open, so the header doesn't pop in. */
function warmPortrait() {
  if (portraitWarm || typeof Image === "undefined") return;
  portraitWarm = true;
  const img = new Image();
  img.decoding = "async";
  img.src = PORTRAIT_SRC;
}

export default function ChatDrawer() {
  const turnstile = useTurnstile();
  const { turns, thinking, pending, needsCheck, ask, clear } = useChat(turnstile);
  const modal = useMedia(MODAL);
  const reduced = useMedia(REDUCED);
  const { pathname } = useLocation();

  const [phase, setPhase] = useState<Phase>("closed");
  const open = phase === "open";
  const [everOpened, setEverOpened] = useState(false);
  const [draft, setDraft] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const returnFocus = useRef(false);
  const titleId = useId();
  const inputId = useId();

  // A turn that arrived while this component was mounted types out and is
  // announced; turns restored from sessionStorage show at once, silently.
  const [seen, setSeen] = useState(turns.length);
  const [freshId, setFreshId] = useState<string | null>(null);
  if (turns.length !== seen) {
    setSeen(turns.length);
    const last = turns[turns.length - 1];
    setFreshId(turns.length > seen && last ? last.id : null);
  }
  const fresh = turns.find((t) => t.id === freshId);
  // While a question waits the live region says so; then the answer replaces it.
  const announce = !open
    ? ""
    : thinking
      ? THINKING
      : fresh
        ? (fresh.answer ?? fresh.error?.message ?? "")
        : "";

  useEffect(() => {
    if (phase === "open") {
      inputRef.current?.focus();
    } else if (returnFocus.current) {
      // The launcher is back as soon as the drawer starts to leave.
      returnFocus.current = false;
      launcherRef.current?.focus();
    }
  }, [phase]);

  // Unmount once the slide-out ends. No animation running (reduced motion
  // off-screen, or no CSS at all): at once. A timer covers a lost animationend.
  useEffect(() => {
    if (phase !== "closing") return undefined;
    const el = dialogRef.current;
    const name = el ? window.getComputedStyle(el).animationName : "";
    if (!name || name === "none") {
      setPhase("closed");
      return undefined;
    }
    const timer = window.setTimeout(() => setPhase("closed"), 600);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Open, the page (.rd) is marked so it makes room beside the drawer above
  // 1024px (chat.css): nothing that takes focus sits under it (WCAG 2.4.11).
  // Cleared as the drawer starts to leave, so both slide at once.
  useEffect(() => {
    const page = rootRef.current?.closest<HTMLElement>(".rd");
    if (!open || !page) return undefined;
    page.dataset.chat = "open";
    return () => {
      delete page.dataset.chat;
    };
  }, [open]);

  // Modal: the page behind doesn't scroll, and keeps its scrollbar's room so
  // nothing shifts sideways.
  useEffect(() => {
    if (!open || !modal) return undefined;
    const root = document.documentElement;
    const before = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter };
    root.style.scrollbarGutter = "stable";
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before.overflow;
      root.style.scrollbarGutter = before.gutter;
    };
  }, [open, modal]);

  // Escape closes the drawer wherever focus is, so on wide screens, where the
  // page stays usable beside it, it never sits over links focus has moved to.
  // Focus goes back to the launcher only when it was inside the drawer.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (dismissTip(dialogRef.current)) return;
      const inside = !!dialogRef.current?.contains(document.activeElement);
      returnFocus.current = inside;
      setFreshId(null);
      setPhase("closing");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // While modal the page beside the drawer still takes taps, so a tap there
  // closes it: the tap goes on through and the page unlocks. Focus is left to
  // the tap, not sent back to the launcher.
  useEffect(() => {
    if (!open || !modal) return undefined;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target || dialogRef.current?.contains(target)) return;
      if (launcherRef.current?.contains(target)) return;
      returnFocus.current = false;
      setFreshId(null);
      setPhase("closing");
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, modal]);

  // A page change while modal closes it too (the drawer lives across pages);
  // focus stays where the navigation put it. Beside the page it stays open.
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    if (!modalRef.current) return;
    returnFocus.current = false;
    setFreshId(null);
    setPhase((p) => (p === "open" ? "closing" : p));
  }, [pathname]);

  // A new question (waiting, or answered) moves to the top of the log, so its
  // answer types out into view below it. Only then: while the answer grows,
  // the reader's own scrolling is left alone. Opening jumps there at once.
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    const smooth = wasOpen.current && !reducedRef.current;
    wasOpen.current = true;
    const log = logRef.current;
    const questions = log?.querySelectorAll<HTMLElement>(".c-chat-line-in");
    const latest = questions?.[questions.length - 1];
    if (!log || !latest) return;
    // The line under the newest question (thinking, then the answer) keeps
    // the log's height free, so the question can reach the top even before
    // the answer has typed out; the answer then fills that room.
    log.querySelectorAll<HTMLElement>("[data-room]").forEach((el) => {
      el.style.minHeight = "";
      el.style.marginBottom = "";
      delete el.dataset.room;
    });
    const below = latest.nextElementSibling;
    if (below instanceof HTMLElement) below.dataset.room = "";
    sizeRoom(log);
    const top =
      log.scrollTop + latest.getBoundingClientRect().top - log.getBoundingClientRect().top;
    if (typeof log.scrollTo === "function") {
      log.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    } else {
      log.scrollTop = top;
    }
  }, [open, turns.length, pending]);

  // The log changes height (a phone keyboard closing, a rotation): the room
  // follows, without scrolling, so the reader's place stands.
  useEffect(() => {
    const log = logRef.current;
    if (!open || !log || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => sizeRoom(log));
    observer.observe(log);
    return () => observer.disconnect();
  }, [open]);

  const openDrawer = () => {
    warmPortrait();
    setEverOpened(true);
    setPhase("open");
  };

  const close = (restoreFocus = true) => {
    if (phase !== "open") return;
    returnFocus.current = restoreFocus;
    setFreshId(null);
    setPhase("closing");
  };

  // A link inside the drawer: while modal, the drawer covers the page it opens.
  const onNavigate = () => {
    if (modal) close(false);
  };

  const send = (question: string) => {
    const q = question.trim();
    if (!q || thinking) return;
    // The chips and the Ask button leave or go disabled while it waits; the
    // field keeps focus (and while modal, focus stays inside the drawer).
    inputRef.current?.focus();
    // A spent spam-check token is never resent: useChat resets the widget
    // and waits for a new one itself.
    void ask(q);
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draft.trim() || thinking) return;
    send(draft);
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!dismissTip(dialogRef.current)) close();
      return;
    }
    // While modal, Tab and Shift+Tab wrap inside the drawer.
    if (e.key !== "Tab" || !modal || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const asked = new Set([...turns.map((t) => t.question), ...(pending ? [pending] : [])]);
  const chips = thinking ? [] : CHIPS.filter((c) => !asked.has(c));

  return (
    <div ref={rootRef} className="c-chat">
      {phase !== "open" && (
        <button
          ref={launcherRef}
          type="button"
          className={`rd-btn rd-btn-primary c-chat-launch${everOpened ? " c-chat-launch-back" : ""}`}
          aria-haspopup="dialog"
          onPointerEnter={warmPortrait}
          onFocus={warmPortrait}
          onClick={openDrawer}
        >
          <span className="mono" aria-hidden="true">
            &gt;_
          </span>
          <span className="c-chat-launch-label">Ask about Illona</span>
        </button>
      )}

      {phase !== "closed" && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape and the Tab wrap belong to the dialog as a whole
        <div
          ref={dialogRef}
          className="c-chat-drawer"
          role="dialog"
          aria-labelledby={titleId}
          aria-modal={modal && open ? true : undefined}
          data-closing={phase === "closing" || undefined}
          inert={phase === "closing"}
          onKeyDown={onKeyDown}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && phase === "closing") setPhase("closed");
          }}
        >
          <div className="c-chat-head">
            <Portrait />
            <div className="c-chat-heading">
              <h2 id={titleId} className="c-chat-title">
                Ask about my work
              </h2>
              <p className="c-chat-sub">AI answers from this site</p>
            </div>
            {(turns.length > 0 || thinking) && (
              <IconButton
                label="Clear chat"
                onClick={() => {
                  clear();
                  inputRef.current?.focus();
                }}
              >
                <LuTrash2 aria-hidden="true" />
              </IconButton>
            )}
            <IconButton label="Close" onClick={() => close()}>
              <LuX aria-hidden="true" />
            </IconButton>
          </div>

          {/* Focusable so the conversation can be scrolled from the keyboard. */}
          <ol ref={logRef} className="c-chat-log" aria-label="Conversation" tabIndex={0}>
            <li className="c-chat-line c-chat-line-info mono">
              <LuInfo aria-hidden="true" />
              {INFO}
            </li>
            {turns.map((t) => (
              <TurnLines
                key={t.id}
                turn={t}
                typing={t.id === freshId && !reduced}
                onNavigate={onNavigate}
                onRetry={thinking || t.error?.kind === "daily" ? undefined : () => send(t.question)}
              />
            ))}
            {thinking && pending && (
              <>
                <QuestionLine question={pending} />
                <li className="c-chat-line c-chat-line-out">
                  <span className="c-chat-chev mono" aria-hidden="true">
                    &lt;·
                  </span>
                  <p className="c-chat-thinking mono">
                    thinking
                    <span className="c-chat-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </p>
                </li>
              </>
            )}
          </ol>

          {chips.length > 0 && (
            <div className="c-chat-suggest">
              {chips.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="rd-btn rd-btn-secondary c-chat-chip"
                  onClick={() => send(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {needsCheck && (
            <div className="c-chat-turnstile">
              <TurnstileSlot turnstile={turnstile} />
            </div>
          )}

          <form className="c-chat-input" onSubmit={onSubmit}>
            <span className="c-chat-chev mono" aria-hidden="true">
              &gt;
            </span>
            <label className="sr-only" htmlFor={inputId}>
              Your question
            </label>
            <input
              ref={inputRef}
              id={inputId}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about my projects or stack"
              autoComplete="off"
              maxLength={MAX_QUESTION}
              enterKeyHint="send"
            />
            <button
              type="submit"
              className="rd-btn rd-btn-primary c-chat-send"
              aria-label="Ask"
              disabled={thinking}
            >
              <LuArrowUp aria-hidden="true" />
            </button>
          </form>

          {/* Inside the dialog (modal up to 1024px, where outside content is
              hidden from screen readers), mounted with it before any text. */}
          <p className="sr-only" role="status" aria-live="polite">
            {announce}
          </p>
        </div>
      )}
    </div>
  );
}

function QuestionLine({ question }: { question: string }) {
  return (
    <li className="c-chat-line c-chat-line-in mono">
      <span className="c-chat-chev" aria-hidden="true">
        &gt;
      </span>
      <span className="c-chat-q">{question}</span>
    </li>
  );
}

function TurnLines({
  turn,
  typing,
  onNavigate,
  onRetry,
}: {
  turn: ChatTurn;
  typing: boolean;
  onNavigate: () => void;
  onRetry?: () => void;
}) {
  return (
    <>
      <QuestionLine question={turn.question} />
      {turn.error ? (
        <ErrorLine turn={turn} onNavigate={onNavigate} onRetry={onRetry} />
      ) : (
        <Answer turn={turn} typing={typing} onNavigate={onNavigate} />
      )}
    </>
  );
}
