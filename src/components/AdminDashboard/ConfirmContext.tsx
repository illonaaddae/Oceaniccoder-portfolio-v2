import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { IconType } from "react-icons";
import { LuCircleCheck, LuInfo, LuTrash2 } from "react-icons/lu";
import "@/redesign/redesign.css";
import "./confirm.css";

export interface ConfirmChoice {
  value: string;
  label: string;
}

interface ConfirmOptions {
  message: string;
  description?: string;
  confirmLabel?: string;
  /** The button that closes without acting (default "Cancel"). */
  cancelLabel?: string;
  confirmClass?: string;
  /** Leave out for a delete (red). "neutral" for an ordinary change. */
  variant?: "danger" | "success" | "neutral";
  /** The icon at the top; each variant has its own default. */
  icon?: IconType;
  // Optional radio group shown above the buttons, for confirmations that need
  // to capture a value rather than a plain yes/no. When present, confirming
  // resolves the selected `value` instead of `true`.
  choices?: ConfirmChoice[];
  choiceLabel?: string;
  defaultChoice?: string;
}

// Resolves false on cancel. On confirm, resolves the selected choice when
// `choices` was supplied, otherwise true — so existing truthy-checking callers
// are unaffected.
type ConfirmFn = (opts: ConfirmOptions | string) => Promise<boolean | string>;

// No usable default: a caller outside the provider used to get a function that
// resolved false, so every delete it guarded was cancelled with no dialog.
const ConfirmContext = createContext<ConfirmFn | null>(null);

export const useConfirm = (): ConfirmFn => {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return confirm;
};

/**
 * The dashboard's confirm where there is one; the browser's own box only
 * outside it (a component rendered on its own, as in a test).
 */
export const useConfirmOrNative = (): ConfirmFn => {
  const confirm = useContext(ConfirmContext);
  return (
    confirm ??
    ((opts) => Promise.resolve(window.confirm(typeof opts === "string" ? opts : opts.message)))
  );
};

/** Asks before closing over unsaved changes, in the dashboard's own dialog. */
export const DISCARD = {
  message: "Discard your unsaved changes?",
  description: "What you changed since the last save will be lost.",
  confirmLabel: "Discard",
  cancelLabel: "Keep editing",
} as const;

interface State {
  message: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "success" | "neutral";
  icon?: IconType;
  choices?: ConfirmChoice[];
  choiceLabel?: string;
  defaultChoice?: string;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [choice, setChoice] = useState<string>("");
  const resolveRef = useRef<((v: boolean | string) => void) | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isOpen = state !== null;

  // Stable across renders: the whole dashboard reads this context, so a new
  // function each time would re-render it whenever the dialog opens or closes.
  const confirm = useCallback<ConfirmFn>((opts) => {
    const normalised: State = typeof opts === "string" ? { message: opts } : opts;
    if (resolveRef.current) {
      // One dialog at a time: a second request replaces the open one, which
      // settles as cancelled. Overwriting the resolver left the first caller
      // awaiting forever; queuing would keep a caller waiting on a dialog
      // nobody has seen yet. Focus still returns to the first trigger.
      resolveRef.current(false);
    } else {
      // A caller that chains a second confirm after the first settles runs
      // before the first dialog unmounts, so focus can still be inside it.
      // Keep the original trigger then; the dialog's own button is about to go.
      const active = document.activeElement;
      if (!overlayRef.current?.contains(active)) {
        returnFocusRef.current = active instanceof HTMLElement ? active : null;
      }
    }
    return new Promise<boolean | string>((resolve) => {
      resolveRef.current = resolve;
      setChoice(normalised.defaultChoice ?? normalised.choices?.[0]?.value ?? "");
      setState(normalised);
    });
  }, []);

  const close = useCallback((value: boolean | string) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setState(null);
  }, []);

  // Leaving the dashboard (logout, route change) with a dialog open would
  // otherwise leave its caller awaiting an answer that can never come.
  useEffect(
    () => () => {
      resolveRef.current?.(false);
      resolveRef.current = null;
    },
    [],
  );

  // Cancel, not the destructive button, takes focus, so a stray Enter can't
  // delete anything. Runs per request, so a replacing dialog is focused too.
  useEffect(() => {
    if (state) cancelRef.current?.focus();
  }, [state]);

  // While open the dialog is modal: everything else on the page is inert and
  // can't scroll, and Escape cancels. On close, focus goes back to whatever
  // opened it.
  useEffect(() => {
    if (!isOpen) return;
    const background = Array.from(document.body.children).filter(
      (el) =>
        el !== overlayRef.current &&
        !el.hasAttribute("inert") &&
        // Toasts stay live: a change made in here is announced.
        !el.hasAttribute("data-live-root"),
    );
    background.forEach((el) => el.setAttribute("inert", ""));
    // A class of its own, not body.style.overflow: Modal writes that too, and
    // saving and restoring it around a Modal's cleanup wrote a stale lock back.
    document.documentElement.classList.add("confirm-open");

    // Capture phase, and stopped there: a Modal underneath also closes on
    // Escape from a document listener, and one key press should only cancel
    // this dialog.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close(false);
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      background.forEach((el) => el.removeAttribute("inert"));
      document.documentElement.classList.remove("confirm-open");
      restoreFocus(returnFocusRef.current);
      returnFocusRef.current = null;
    };
  }, [isOpen, close]);

  // Confirming a dialog that offered choices resolves the selection, so the
  // caller gets the picked value rather than a bare true.
  const accept = () => close(state?.choices?.length ? choice : true);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state &&
        createPortal(
          <ConfirmView
            overlayRef={overlayRef}
            cancelRef={cancelRef}
            state={state}
            titleId={titleId}
            descriptionId={descriptionId}
            choice={choice}
            onChoice={setChoice}
            onCancel={() => close(false)}
            onAccept={accept}
          />,
          document.body,
        )}
    </ConfirmContext.Provider>
  );
}

function restoreFocus(target: HTMLElement | null) {
  if (target?.isConnected) {
    target.focus();
    if (document.activeElement === target) return;
  }
  // The trigger is gone (its row menu closed as the dialog opened) or can no
  // longer take focus. Land on the page's main region (MainLayout's
  // #main-content, which carries tabIndex={-1} for this; the dashboard nests
  // its own <main> inside it), rather than leaving keyboard and screen reader
  // users at the top of <body>. This runs as the dialog closes, before the
  // caller acts on the answer, so it does not cover a row that a confirmed
  // delete removes later.
  document.getElementById("main-content")?.focus();
}

const DEFAULT_ICON: Record<"danger" | "success" | "neutral", IconType> = {
  danger: LuTrash2,
  success: LuCircleCheck,
  neutral: LuInfo,
};

/** The dashboard's theme, read from its own root, so the dialog matches it. */
function dashboardMode(): "light" | "dark" {
  const root = document.querySelector<HTMLElement>(".rd[data-niche][data-mode]");
  return root?.dataset.mode === "dark" ? "dark" : "light";
}

function ConfirmView({
  overlayRef,
  cancelRef,
  state,
  titleId,
  descriptionId,
  choice,
  onChoice,
  onCancel,
  onAccept,
}: {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  cancelRef: React.RefObject<HTMLButtonElement | null>;
  state: State;
  titleId: string;
  descriptionId: string;
  choice: string;
  onChoice: (v: string) => void;
  onCancel: () => void;
  onAccept: () => void;
}) {
  const tone = state.variant ?? "danger";
  const Icon = state.icon ?? DEFAULT_ICON[tone];
  return (
    <div ref={overlayRef} className="rd code cf-root" data-niche="code" data-mode={dashboardMode()}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="cf-card"
        data-tone={tone}
      >
        <span className="cf-icon" aria-hidden="true">
          <Icon />
        </span>
        <h2 id={titleId} className="cf-title">
          {state.message}
        </h2>
        <p id={descriptionId} className="cf-desc">
          {state.description ?? "This action cannot be undone."}
        </p>
        {state.choices && state.choices.length > 0 && (
          <fieldset className="cf-choices">
            {state.choiceLabel && <legend className="cf-legend">{state.choiceLabel}</legend>}
            {state.choices.map((option) => (
              <label key={option.value} className="cf-choice">
                <input
                  type="radio"
                  name="confirm-choice"
                  value={option.value}
                  checked={choice === option.value}
                  onChange={() => onChoice(option.value)}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        )}
        <div className="cf-actions">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rd-btn rd-btn-secondary cf-btn"
          >
            {state.cancelLabel ?? "Cancel"}
          </button>
          <button type="button" onClick={onAccept} className="rd-btn cf-btn cf-go">
            {state.confirmLabel ?? (tone === "danger" ? "Delete" : "Confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
