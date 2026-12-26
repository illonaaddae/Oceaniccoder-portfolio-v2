import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab from the last control goes to the first, Shift+Tab from the first to the last. */
function trapTab(e: KeyboardEvent, box: HTMLElement) {
  const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === box || !box.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !box.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

type Props = {
  title: string;
  line: string;
  /** Hides the title and line on screen (screen readers still get them). */
  hideLead?: boolean;
  /** The button that opened the sheet; focus goes back to it on close. */
  opener: HTMLElement | null;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * A bottom sheet over the links page (the approved v12 mockup's sheet). It is
 * a modal dialog: focus moves in and stays in, Escape or the backdrop closes
 * it, the page behind can't scroll, and focus goes back to the opener after.
 * The page marks everything behind it inert while it's open.
 */
export function Sheet({ title, line, hideLead, opener, closeLabel, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const lineId = useId();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === "Tab" && ref.current) trapTab(e, ref.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      html.style.overflow = overflow;
      // The opener can be gone (the saved page re-rendered the section):
      // then focus goes to the page's main, not to <body>.
      const back = opener?.isConnected ? opener : document.getElementById("rd-main");
      back?.focus({ preventScroll: true });
    };
  }, [opener]);

  const lead = hideLead ? "sr-only" : undefined;
  return (
    <div className="lk-sheet-layer">
      <div className="lk-sheet-bg" aria-hidden="true" onClick={onClose} />
      <div
        ref={ref}
        className="lk-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={lineId}
        tabIndex={-1}
      >
        <span className="lk-sheet-grab" aria-hidden="true" />
        <h2 id={titleId} className={lead ? `lk-sheet-title ${lead}` : "lk-sheet-title"}>
          {title}
        </h2>
        <p id={lineId} className={lead ? `lk-sheet-line ${lead}` : "lk-sheet-line"}>
          {line}
        </p>
        {children}
        <button type="button" className="rd-btn rd-btn-secondary lk-sheet-close" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * A field's error, under it. Not a live region: the form moves focus to the
 * field, whose aria-describedby points here, so the error is read once.
 */
export function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="lk-field-error">
      {message}
    </p>
  );
}
