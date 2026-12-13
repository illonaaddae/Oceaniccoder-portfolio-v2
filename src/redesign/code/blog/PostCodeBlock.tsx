import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { LuCheck, LuCopy } from "react-icons/lu";
import SyntaxHighlighter, { detectLanguage, resolveLanguage } from "@/lib/prismLight";

type CopyState = "idle" | "copied" | "failed";

/** How long "Copied" (or "Couldn't copy") stays on the button. */
const RESET_MS = 2000;

/**
 * Puts text on the clipboard: the Clipboard API where there is one, else a
 * hidden textarea and the older copy command (http pages, older Safari).
 * Focus goes back where it was, so the reader stays on the button.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Denied or unavailable: try the fallback. */
  }
  const before = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  try {
    area.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    before?.focus({ preventScroll: true });
  }
}

/** True while the element is wider than its box (then it must take focus to scroll). */
function useOverflows<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(check);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  return { ref, overflows };
}

/**
 * A fenced code block in a post: a bar with the language and a Copy button,
 * then the code, coloured by Prism's token classes (blog.css styles them
 * with the --syn-* tokens). Long lines wrap (blog.css); if anything still
 * overflows, the block takes keyboard focus so it can be scrolled without a
 * mouse.
 */
export default function PostCodeBlock({
  code,
  language,
}: {
  code: string;
  language: string | null;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { ref, overflows } = useOverflows<HTMLDivElement>();
  const labelId = useId();

  useEffect(() => () => clearTimeout(timer.current), []);

  const prism =
    resolveLanguage(language) ?? (language ? null : resolveLanguage(detectLanguage(code)));
  const label = language ?? "code";

  async function copy() {
    const ok = await copyText(code);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), RESET_MS);
  }

  return (
    <div className="bl-codeblock">
      <div className="bl-codebar">
        <span className="bl-codelang mono" id={labelId}>
          {label}
        </span>
        <button
          type="button"
          className="rd-btn bl-copy"
          aria-describedby={labelId}
          onClick={() => void copy()}
        >
          {state === "copied" ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
          {state === "copied" ? "Copied" : state === "failed" ? "Couldn’t copy" : "Copy"}
        </button>
        <span className="sr-only" role="status" aria-live="polite">
          {state === "copied" ? "Copied" : state === "failed" ? "Couldn’t copy" : ""}
        </span>
      </div>
      <div
        ref={ref}
        className="bl-codescroll"
        {...(overflows
          ? { tabIndex: 0, role: "region", "aria-label": `Code, ${label}` }
          : undefined)}
      >
        <SyntaxHighlighter
          language={prism ?? "text"}
          useInlineStyles={false}
          wrapLongLines
          className="bl-code"
          codeTagProps={{ className: prism && prism !== "text" ? `language-${prism}` : undefined }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}
