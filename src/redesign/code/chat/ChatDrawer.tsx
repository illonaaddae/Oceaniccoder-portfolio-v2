/* global HTMLOListElement */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { LuArrowUp, LuArrowUpRight, LuInfo, LuRotateCcw, LuX } from "react-icons/lu";
import TurnstileSlot from "@/components/TurnstileSlot";
import { useTurnstile } from "@/hooks/useTurnstile";
import Portrait from "./Portrait";
import { useChat, type ChatSource, type ChatTurn } from "./useChat";
import { useTypedText } from "./useTypedText";
import "./chat.css";

/**
 * The site assistant: a `>_ Ask about Illona` pill that opens a console
 * drawer from the right. Mounted once in CodeLayout, so the conversation
 * survives page changes. Non-modal beside the page on wide screens, a modal
 * full-screen sheet on phones. Answers are plain text, never HTML.
 */

const BASE = "/new/code";
const NARROW = "(max-width: 600px)";
const REDUCED = "(prefers-reduced-motion: reduce)";
const MAX_QUESTION = 1000;
const CHIPS = ["What's your stack?", "Walk me through a project", "How do I reach you?"];
const INFO = "Ask about my projects, stack or experience. Answers can be wrong.";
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

const sitePath = (path: string) => {
  const rest = path.replace(/^\/+/, "");
  return rest ? `${BASE}/${rest}` : BASE;
};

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

function ErrorLine({ turn, onNavigate }: { turn: ChatTurn; onNavigate: () => void }) {
  const error = turn.error;
  if (!error) return null;
  const hello = error.kind === "daily" || error.kind === "down";
  return (
    <li className="c-chat-line c-chat-line-info mono">
      <LuInfo aria-hidden="true" />
      <span>
        {error.message}
        {hello && (
          <>
            {" "}
            <Link to={`${BASE}/hello`} className="c-chat-hello" onClick={onNavigate}>
              Say hello
            </Link>
          </>
        )}
      </span>
    </li>
  );
}

export default function ChatDrawer() {
  const turnstile = useTurnstile();
  const { turns, thinking, pending, needsCheck, ask, clear } = useChat(turnstile);
  const narrow = useMedia(NARROW);
  const reduced = useMedia(REDUCED);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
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
    if (turns.length > seen && last) {
      setFreshId(last.id);
      // A failed question goes back in the field, ready to resend.
      if (last.error) setDraft((d) => (d.trim() ? d : last.question));
    } else {
      setFreshId(null);
    }
  }
  const fresh = turns.find((t) => t.id === freshId);
  const announce = open && fresh ? (fresh.answer ?? fresh.error?.message ?? "") : "";

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current = false;
      launcherRef.current?.focus();
    }
  }, [open]);

  // Full screen on phones: the page behind doesn't scroll.
  useEffect(() => {
    if (!open || !narrow) return undefined;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [open, narrow]);

  // Keep the newest line in view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [open, turns.length, pending]);

  const close = (restoreFocus = true) => {
    returnFocus.current = restoreFocus;
    setFreshId(null);
    setOpen(false);
  };

  // A link inside the drawer: on phones the sheet covers the page it opens.
  const onNavigate = () => {
    if (narrow) close(false);
  };

  const send = (question: string) => {
    const q = question.trim();
    if (!q || thinking) return;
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
      close();
      return;
    }
    // Modal on phones: Tab and Shift+Tab wrap inside the sheet.
    if (e.key !== "Tab" || !narrow || !dialogRef.current) return;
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
    <div className="c-chat">
      {!open && (
        <button
          ref={launcherRef}
          type="button"
          className="rd-btn rd-btn-primary c-chat-launch"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="mono" aria-hidden="true">
            &gt;_
          </span>
          Ask about Illona
        </button>
      )}

      {open && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape and the Tab wrap belong to the dialog as a whole
        <div
          ref={dialogRef}
          className="c-chat-drawer"
          role="dialog"
          aria-labelledby={titleId}
          aria-modal={narrow ? true : undefined}
          onKeyDown={onKeyDown}
        >
          <div className="c-chat-head">
            <Portrait />
            <div className="c-chat-heading">
              <h2 id={titleId} className="c-chat-title">
                Ask about my work
              </h2>
              <p className="c-chat-sub">AI answers from this site</p>
            </div>
            <button
              type="button"
              className="c-chat-icon"
              aria-label="Clear the conversation"
              onClick={() => {
                clear();
                inputRef.current?.focus();
              }}
            >
              <LuRotateCcw aria-hidden="true" />
            </button>
            <button
              type="button"
              className="c-chat-icon"
              aria-label="Close"
              onClick={() => close()}
            >
              <LuX aria-hidden="true" />
            </button>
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
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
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
}: {
  turn: ChatTurn;
  typing: boolean;
  onNavigate: () => void;
}) {
  return (
    <>
      <QuestionLine question={turn.question} />
      {turn.error ? (
        <ErrorLine turn={turn} onNavigate={onNavigate} />
      ) : (
        <Answer turn={turn} typing={typing} onNavigate={onNavigate} />
      )}
    </>
  );
}
