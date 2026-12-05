import { useEffect, useState } from "react";
import { fromMinor, toMinor } from "@/utils/quoteMath";

/** Shown under a price box holding text that isn't an amount; the sidebar reuses it. */
export const INVALID_AMOUNT = "Enter a valid amount, e.g. 1,250.00.";

const inputCls = "glass-input w-full rounded-lg px-3 py-2 min-h-11";

/**
 * Money box: keeps the typed text and reports whether it is a valid amount
 * through onValidity, so the editor can block Next/Save while it is not.
 */
export function PriceInput({
  id,
  label,
  minor,
  onChange,
  onValidity,
  error,
  hint,
  caption,
}: {
  id: string;
  label: string;
  minor: number;
  onChange: (m: number) => void;
  onValidity?: (id: string, ok: boolean) => void;
  error?: string;
  /** Help shown under the box and read with it. */
  hint?: string;
  /** Short text shown above the box; the start of `label`, which screen readers hear. */
  caption?: string;
}) {
  const [text, setText] = useState(minor ? fromMinor(minor) : "");
  const [bad, setBad] = useState(false);
  // A box that disappears (item removed) must not keep blocking the editor.
  useEffect(() => () => onValidity?.(id, true), [id, onValidity]);
  const shown = bad ? INVALID_AMOUNT : error;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : "", shown ? errorId : ""].filter(Boolean).join(" ");
  return (
    <div>
      {caption && (
        <span aria-hidden className="block text-xs mb-1" style={{ color: "var(--text-secondary)" }}>
          {caption}
        </span>
      )}
      <input
        aria-label={label}
        aria-invalid={shown ? true : undefined}
        aria-describedby={describedBy || undefined}
        inputMode="decimal"
        placeholder={label === "Discount" ? "Discount" : "0.00"}
        className={inputCls}
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          const m = v.trim() === "" ? 0 : toMinor(v);
          setBad(m === null);
          onValidity?.(id, m !== null);
          if (m !== null) onChange(m);
        }}
      />
      {hint && (
        <p id={hintId} className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
          {hint}
        </p>
      )}
      {shown && (
        <p id={errorId} className="text-xs mt-1" style={{ color: "var(--status-failed-text)" }}>
          {shown}
        </p>
      )}
    </div>
  );
}
