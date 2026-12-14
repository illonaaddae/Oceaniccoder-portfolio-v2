import type React from "react";
import { useId, useState } from "react";
import {
  PRESET_LABELS,
  customRangeError,
  todayUTC,
  type DateRange,
  type Preset,
  type RangeChoice,
} from "./metrics/range";
import { formatDay, formatSpan } from "./metrics/format";

const PRESETS: Preset[] = ["7d", "30d", "90d", "12m", "custom"];
const SHORT_LABELS: Record<Preset, string> = {
  "7d": "7D",
  "30d": "30D",
  "90d": "90D",
  "12m": "12M",
  custom: "Custom",
};

interface RangePickerProps {
  choice: RangeChoice;
  range: DateRange;
  previous: DateRange;
  onChange: (choice: RangeChoice) => void;
  /** Injectable clock for tests. */
  now?: Date;
}

/**
 * Preset ranges plus custom dates, and the period the deltas compare with.
 * Its parts flow into the parent's flex row; the custom form takes a row of its own.
 */
export function RangePicker({ choice, range, previous, onChange, now }: RangePickerProps) {
  const groupId = useId();
  const errorId = useId();
  const [from, setFrom] = useState(choice.from ?? range.from);
  const [to, setTo] = useState(choice.to ?? range.to);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(choice.preset === "custom");
  const max = todayUTC(now);

  // A new choice from outside (a preset, Apply, storage) resets the form here
  // rather than remounting the picker, which would drop keyboard focus.
  const choiceKey = `${choice.preset}|${choice.from ?? ""}|${choice.to ?? ""}`;
  const [seen, setSeen] = useState(choiceKey);
  if (seen !== choiceKey) {
    setSeen(choiceKey);
    setFrom(choice.from ?? range.from);
    setTo(choice.to ?? range.to);
    setEditing(choice.preset === "custom");
    setError(null);
  }

  const pick = (preset: Preset) => {
    setError(null);
    if (preset === "custom") {
      setEditing(true);
      return;
    }
    setEditing(false);
    onChange({ preset });
  };

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = customRangeError(from, to, now);
    setError(problem);
    if (!problem) onChange({ preset: "custom", from, to });
  };

  const selected = editing ? "custom" : choice.preset;

  return (
    <div className="contents">
      <span id={groupId} className="sr-only">
        Range
      </span>
      <div role="group" aria-labelledby={groupId} className="dash-pills mr-range">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={selected === p}
            onClick={() => pick(p)}
            className="dash-pill"
          >
            {SHORT_LABELS[p]}
            {p !== "custom" && <span className="sr-only">{` (${PRESET_LABELS[p]})`}</span>}
          </button>
        ))}
      </div>

      {/* A live region: a new range reads out once, as the figures redraw. */}
      <p className="cw-meta mr-span-text" role="status">
        <span aria-hidden="true">
          {formatSpan(range, max.slice(0, 4))} · vs {formatSpan(previous, max.slice(0, 4))}
        </span>
        <span className="sr-only">
          {formatDay(range.from)} to {formatDay(range.to)}, compared with {formatDay(previous.from)}{" "}
          to {formatDay(previous.to)}.
        </span>
      </p>

      {editing && (
        <form onSubmit={apply} className="mr-custom" noValidate>
          <label className="lp-form-field mr-date">
            <span className="lp-label">From</span>
            <input
              type="date"
              value={from}
              max={max}
              onChange={(e) => setFrom(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="dash-field"
            />
          </label>
          <label className="lp-form-field mr-date">
            <span className="lp-label">To</span>
            <input
              type="date"
              value={to}
              max={max}
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="dash-field"
            />
          </label>
          <button type="submit" className="rd-btn rd-btn-secondary cw-btn">
            Apply
          </button>
          {error && (
            <p id={errorId} role="alert" className="lp-field-error mr-custom-error">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
