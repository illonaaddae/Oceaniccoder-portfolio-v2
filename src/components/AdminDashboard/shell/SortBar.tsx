import { useId } from "react";
import { LuArrowDown, LuArrowUp } from "react-icons/lu";
import { CustomSelect } from "@/components/ui/CustomSelect";

export type SortDir = "asc" | "desc";

/** One way to sort a list, with how each direction reads aloud. */
export interface SortChoice<K extends string> {
  key: K;
  label: string;
  asc: string;
  desc: string;
}

/**
 * "Sort by" for narrow screens, where the list has no column header to click.
 * A dropdown picks what to sort by; the arrow button flips the order. Hidden
 * from 900px, where the column header takes over (dash.css .dash-sortbar).
 */
export function SortBar<K extends string>({
  choices,
  sortKey,
  dir,
  onPick,
  onFlip,
  theme,
}: {
  choices: SortChoice<K>[];
  sortKey: K;
  dir: SortDir;
  onPick: (key: K) => void;
  onFlip: () => void;
  theme: "light" | "dark";
}) {
  const labelId = useId();
  const current = choices.find((c) => c.key === sortKey) ?? choices[0];
  const Arrow = dir === "asc" ? LuArrowUp : LuArrowDown;
  const now = dir === "asc" ? current.asc : current.desc;
  const next = dir === "asc" ? current.desc : current.asc;
  return (
    <div className="dash-sortbar">
      <span id={labelId} className="sr-only">
        Sort by
      </span>
      <CustomSelect
        value={current.key}
        onChange={(v) => onPick(v as K)}
        options={choices.map((c) => ({ value: c.key, label: `Sort: ${c.label}` }))}
        theme={theme}
        labelId={labelId}
        className="dash-sortbar-select"
      />
      <button
        type="button"
        className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
        aria-label={`Order: ${now}. Change to ${next}`}
        title={`Change to ${next}`}
        onClick={onFlip}
      >
        <Arrow aria-hidden="true" />
      </button>
    </div>
  );
}
