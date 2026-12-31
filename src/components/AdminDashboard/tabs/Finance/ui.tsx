// Small building blocks shared by the Finance views: money formatting,
// progress bars, labelled fields and buttons. They use the redesigned
// dashboard's panels, fields (dash-field), pills and buttons (rd-btn), and the
// design-system pickers, so Finance looks like the rest of the admin.
// finance.css maps the older colour names the views use onto the tokens.
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useId, useRef } from "react";
import { formatMinor, toMinor } from "@/utils/quoteMath";
import { CustomSelect, type SelectGroup } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { MonthPicker } from "@/components/ui/MonthPicker";

type Theme = "light" | "dark";

/** The dashboard theme, provided once by FinanceTab for the themed controls. */
export const FinanceThemeContext = createContext<Theme>("dark");
export const useTheme = () => useContext(FinanceThemeContext);

export const muted: React.CSSProperties = { color: "var(--text-2)" };
export const strong: React.CSSProperties = { color: "var(--text)" };

/** "GH₵ 1,250.00". */
export const cedis = (minor: number) => formatMinor(minor, "GH₵");

/** "2027-04" → "Apr 2027". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "2028-12-06" → "6 Dec 2028". */
export const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Pesewas → the text a money input starts with ("1250.5" style, no grouping). */
export const minorToInput = (minor: number) => (minor ? String(minor / 100) : "");

/** Money input text → pesewas, or null when it isn't a valid amount. */
export const inputToMinor = (text: string) => (text.trim() === "" ? 0 : toMinor(text));

export function Card({
  title,
  children,
  action,
}: {
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="ov-panel fin-card" aria-label={title}>
      {(title || action) && (
        <div className="fin-ph">
          {title && <h2 className="ov-ph-title">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A big figure with a label and an optional note under it. */
export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="fin-stat">
      <p className="fin-stat-label">{label}</p>
      <p className="fin-stat-value">{value}</p>
      {note && <p className="fin-stat-note">{note}</p>}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="fin-bar"
    >
      <span className="fin-bar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** The dashboard's text field. The theme argument is kept for callers. */
export const inputClass = (_theme?: Theme) => "dash-field";

function FieldLabel({
  id,
  htmlFor,
  label,
  srLabel,
  required,
}: {
  id?: string;
  htmlFor?: string;
  label: string;
  /** A fuller name for screen readers, such as "Market amount" for a row's "Amount". */
  srLabel?: string;
  required?: boolean;
}) {
  const asterisk = required && <span aria-hidden="true"> *</span>;
  const words = srLabel ? (
    <>
      <span className="sr-only">{srLabel}</span>
      <span aria-hidden="true">{label}</span>
    </>
  ) : (
    label
  );
  if (htmlFor)
    return (
      <label id={id} htmlFor={htmlFor} className="lp-label">
        {words}
        {asterisk}
      </label>
    );
  // The pickers are named through aria-labelledby, which reads hidden text
  // too, so the id goes on the words alone and the asterisk sits outside.
  return (
    <span className="lp-label">
      <span id={id}>
        {words}
        {/* A button can't carry aria-required; the name says it instead. */}
        {required && <span className="sr-only"> (required)</span>}
      </span>
      {asterisk}
    </span>
  );
}

function Hint({ id, hint }: { id: string; hint?: string }) {
  if (!hint) return null;
  return (
    <p id={id} className="lp-hint">
      {hint}
    </p>
  );
}

export function TextField({
  label,
  srLabel,
  name,
  value,
  onChange,
  required,
  maxLength,
  inputMode,
  placeholder,
  hint,
  error,
}: {
  label: string;
  /** A fuller name for screen readers (see FieldLabel). */
  srLabel?: string;
  /** The field's name in its form, so a refusal about it can focus it (focusField). */
  name?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  maxLength?: number;
  inputMode?: "decimal";
  placeholder?: string;
  hint?: string;
  /** A message about this field: marks it invalid and is read with it. */
  error?: string | null;
}) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="fin-field">
      <FieldLabel htmlFor={id} label={label} srLabel={srLabel} required={required} />
      <input
        id={id}
        name={name}
        type="text"
        value={value}
        required={required}
        maxLength={maxLength}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`dash-field${inputMode === "decimal" ? " fin-num" : ""}`}
      />
      <Hint id={`${id}-hint`} hint={hint} />
      {error && (
        <p id={`${id}-error`} role="alert" className="lp-field-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** A GH₵ amount typed as text ("1,250.50"); the parent parses it with inputToMinor. */
/** A US dollar amount from cents, "US$ 500.00". */
export const usd = (cents: number) =>
  `US$ ${(cents / 100).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function MoneyField(props: {
  label: string;
  srLabel?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  error?: string | null;
}) {
  return <TextField {...props} inputMode="decimal" placeholder="0.00" maxLength={16} />;
}

/** A day, "YYYY-MM-DD". A required date can't be cleared back to empty. */
export function DateField({
  label,
  srLabel,
  value,
  onChange,
  required,
  hint,
}: {
  label: string;
  srLabel?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
}) {
  const id = useId();
  const theme = useTheme();
  return (
    <div className="fin-field">
      <FieldLabel id={id} label={label} srLabel={srLabel} required={required} />
      <DatePicker
        value={value}
        onChange={(v) => {
          if (v || !required) onChange(v);
        }}
        theme={theme}
        labelId={id}
        describedBy={hint ? `${id}-hint` : undefined}
        size="sm"
        placeholder="Pick a date"
      />
      <Hint id={`${id}-hint`} hint={hint} />
    </div>
  );
}

/** A month, "YYYY-MM". */
export function MonthField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  const id = useId();
  const theme = useTheme();
  return (
    <div className="fin-field">
      <FieldLabel id={id} label={label} />
      <MonthPicker
        value={value}
        onChange={onChange}
        theme={theme}
        labelId={id}
        describedBy={hint ? `${id}-hint` : undefined}
        size="sm"
      />
      <Hint id={`${id}-hint`} hint={hint} />
    </div>
  );
}

export function Select<T extends string>({
  label,
  srLabel,
  value,
  options,
  groups,
  searchable,
  placeholder,
  onChange,
  required,
  hint,
}: {
  label: string;
  srLabel?: string;
  value: T;
  hint?: string;
  options?: { value: T; label: string }[];
  /** Options under group headings, instead of `options`. */
  groups?: SelectGroup[];
  searchable?: boolean;
  placeholder?: string;
  onChange: (value: T) => void;
  required?: boolean;
}) {
  const id = useId();
  const theme = useTheme();
  return (
    <div className="fin-field">
      <FieldLabel id={id} label={label} srLabel={srLabel} required={required} />
      <CustomSelect
        value={value}
        onChange={(v) => onChange(v as T)}
        options={options}
        groups={groups}
        searchable={searchable}
        placeholder={placeholder}
        theme={theme}
        labelId={id}
        describedBy={hint ? `${id}-hint` : undefined}
        size="sm"
      />
      <Hint id={`${id}-hint`} hint={hint} />
    </div>
  );
}

/** A visible focus ring for a small control on a panel (see finance.css). */
export const focusRing = (_theme?: Theme) => "fin-ring";

export function Button({
  children,
  onClick,
  type = "button",
  variant = "secondary",
  disabled,
  label,
  expanded,
  controls,
  pressed,
  ref,
  id,
  opensDrawer,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  /** "quiet" is a borderless text action for things done rarely. */
  variant?: "primary" | "secondary" | "danger" | "quiet";
  /**
   * Its request is running. The button stays focusable and announced as
   * unavailable (aria-disabled) and ignores presses; a disabled button would
   * drop focus to the page for a keyboard user who just pressed it.
   */
  disabled?: boolean;
  /** Accessible name when the visible text alone is ambiguous. */
  label?: string;
  /** For a button that shows and hides a region: whether it is shown, and its id. */
  expanded?: boolean;
  controls?: string;
  /** For one of a set of toggle buttons: whether it is the chosen one. */
  pressed?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
  /** For focus to come back to it, e.g. after an inline form it opened closes. */
  id?: string;
  /**
   * Opens a side drawer. The button takes focus as it is clicked, so the
   * drawer can give focus back to it on close: Safari doesn't focus a
   * button on a mouse click, and the drawer would fall back to the page.
   */
  opensDrawer?: boolean;
}) {
  const look = {
    primary: "rd-btn rd-btn-primary cw-btn",
    secondary: "rd-btn rd-btn-secondary cw-btn",
    danger: "rd-btn rd-btn-secondary cw-btn cw-delete",
    quiet: "fin-quiet",
  }[variant];
  return (
    <button
      ref={ref}
      id={id}
      type={type}
      onClick={(e) => {
        // Also stops a busy submit button sending its form again.
        if (disabled) return e.preventDefault();
        if (opensDrawer) e.currentTarget.focus();
        onClick?.();
      }}
      aria-disabled={disabled || undefined}
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-pressed={pressed}
      className={look}
    >
      {children}
    </button>
  );
}

/** A form's inline error, announced when it appears. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="lp-field-error">
      {message}
    </p>
  );
}

/** Moves focus to a form's first field as it opens, inline or in a drawer. Put the ref on the form. */
export function useFocusFirstField<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    // A form that is part of the page rather than opened by a button
    // (enabled false) leaves focus where it is.
    if (!enabled) return;
    // Text boxes and the picker buttons; not a month picker's step arrows.
    ref.current?.querySelector<HTMLElement>("input, textarea, [aria-haspopup]")?.focus();
    // Runs as the form opens only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

/** Focuses the form field with this name, for a refusal about that field. */
export function focusField(form: HTMLFormElement | null, name: string) {
  const field = form?.elements.namedItem(name);
  if (field instanceof HTMLElement) field.focus();
}

// Renders a focus request waits for its target: another update can render
// first, before the target is on screen.
const FOCUS_TRIES = 3;

/**
 * Focuses what `find` returns after the next render: for focus that has to
 * land on something the render brings back, such as the button an inline
 * form hid while it was open. A request whose target isn't there yet waits up
 * to three renders, and is dropped if the owner moves focus meanwhile.
 */
export function useFocusAfterRender() {
  const pending = useRef<{
    find: () => HTMLElement | null | undefined;
    tries: number;
    from: Element | null;
  } | null>(null);
  useEffect(() => {
    const request = pending.current;
    if (!request) return;
    const now = document.activeElement;
    // Focus went somewhere else on purpose: leave it there.
    if (now && now !== document.body && now !== request.from) {
      pending.current = null;
      return;
    }
    const target = request.find();
    request.tries += 1;
    if (target || request.tries >= FOCUS_TRIES) pending.current = null;
    target?.focus();
  });
  return useCallback((find: () => HTMLElement | null | undefined) => {
    pending.current = { find, tries: 0, from: document.activeElement };
  }, []);
}
