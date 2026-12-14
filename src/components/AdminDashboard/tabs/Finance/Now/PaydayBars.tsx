// The payday as two bars on one scale: what comes in (the salary, and
// anything she counts) and where it goes. What nothing covers is hatched.
// Beside it, every line with its figure, and the ways to cover a gap.
import { useId } from "react";
import type React from "react";
import { cedis } from "../ui";
import type { Cover, CoverSource } from "./cover";

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

export function PaydayBars({
  cover,
  salaryOnly,
  sources,
  salaryMinor,
  options,
}: {
  /** With every counted source. */
  cover: Cover;
  /** With the salary alone, for the short-by figure. */
  salaryOnly: Cover;
  sources: CoverSource[];
  salaryMinor: number;
  /** The ways to cover a gap, shown beside the list when there is one. */
  options?: React.ReactNode;
}) {
  const inMinor = sources.reduce((a, s) => a + (cover.sourceUse.get(s.key) ?? 0), 0);
  const outMinor = cover.lines.reduce((a, l) => a + l.needMinor, 0);
  const scale = Math.max(inMinor, outMinor, 1);
  const pct = (minor: number) => `${(minor / scale) * 100}%`;
  // A piece under a tenth of the bar is too thin for its name; the list has it.
  const named = (minor: number, label: string) => (minor / scale >= 0.1 ? label : "");
  const potsMinor = cover.lines
    .filter((l) => l.kind === "pot" && l.key !== "rent")
    .reduce((a, l) => a + l.needMinor, 0);
  const short = salaryOnly.shortMinor;

  return (
    <div className="fin-bars">
      <dl className="fin-bars-figs">
        <div>
          <dt>This payday needs</dt>
          <dd>{whole(salaryOnly.needMinor)}</dd>
        </div>
        <div>
          <dt>Salary</dt>
          <dd>{whole(salaryMinor)}</dd>
        </div>
        {short > 0 ? (
          <div data-tone="warn">
            <dt>Short by, salary alone</dt>
            <dd>{whole(short)}</dd>
          </div>
        ) : (
          <div>
            <dt>Into pots</dt>
            <dd>{whole(potsMinor)}</dd>
          </div>
        )}
      </dl>

      <div className="fin-bars-rows" aria-hidden="true">
        <span className="fin-bars-label">Coming in</span>
        <div className="fin-bars-row">
          {sources.map((s) => {
            const use = cover.sourceUse.get(s.key) ?? 0;
            if (use <= 0) return null;
            return (
              <span key={s.key} data-kind={s.kind} style={{ width: pct(use) }}>
                {named(use, s.label)}
              </span>
            );
          })}
        </div>
        <span className="fin-bars-label">Going to</span>
        <div className="fin-bars-row">
          {cover.lines.flatMap((l, i) => {
            const coveredMinor = l.needMinor - l.uncoveredMinor;
            const out: React.ReactElement[] = [];
            if (coveredMinor > 0)
              out.push(
                <span
                  key={l.key}
                  data-step={Math.min(i, 4)}
                  data-spare={l.key === "spare" || undefined}
                  style={{ width: pct(coveredMinor) }}
                >
                  {named(coveredMinor, l.label)}
                </span>,
              );
            if (l.uncoveredMinor > 0)
              out.push(
                <span key={`${l.key}-gap`} data-gap="" style={{ width: pct(l.uncoveredMinor) }}>
                  {coveredMinor > 0 ? "" : named(l.uncoveredMinor, l.label)}
                </span>,
              );
            return out;
          })}
        </div>
      </div>

      <div className="fin-bars-body" data-solo={!options || undefined}>
        <ul className="fin-bars-list" aria-label="This payday's split">
          {cover.lines.map((l, i) => (
            <li key={l.key}>
              <span
                className="fin-bars-swatch"
                data-step={Math.min(i, 4)}
                data-spare={l.key === "spare" || undefined}
                data-gap={l.uncoveredMinor >= l.needMinor || undefined}
                aria-hidden="true"
              />
              <span className="fin-bars-name">{l.label}</span>
              <span className="fin-bars-amount">{cedis(l.needMinor)}</span>
              {l.uncoveredMinor > 0 ? (
                <span className="fin-bars-sub" data-tone="warn">
                  {`${cedis(l.uncoveredMinor)} not covered`}
                </span>
              ) : (
                l.sub && <span className="fin-bars-sub">{l.sub}</span>
              )}
            </li>
          ))}
        </ul>
        {options}
      </div>
    </div>
  );
}

export interface CoverOption {
  source: CoverSource;
  on: boolean;
  /** One line under its name, such as what it leaves behind. */
  note: string;
}

/** The ways to cover the gap: a switch for each source she may count. */
export function CoverOptions({
  shortMinor,
  options,
  onToggle,
  onChangeSplit,
}: {
  shortMinor: number;
  options: CoverOption[];
  onToggle: (key: string) => void;
  onChangeSplit: () => void;
}) {
  const noteId = useId();
  return (
    <section className="fin-cover" aria-labelledby="fin-cover-title">
      <h3 id="fin-cover-title" className="fin-cover-title">
        {`Cover the ${cedis(shortMinor)}`}
      </h3>
      {options.map((o) => (
        <div key={o.source.key} className="fin-cover-way" data-on={o.on || undefined}>
          <button
            type="button"
            role="switch"
            aria-checked={o.on}
            aria-describedby={`${noteId}-${o.source.key}`}
            className="fin-switch"
            onClick={() => onToggle(o.source.key)}
          >
            <span className="fin-switch-track" aria-hidden="true" />
            <span className="fin-cover-name">
              {`${o.source.label} · ${cedis(o.source.amountMinor)}`}
            </span>
          </button>
          <p id={`${noteId}-${o.source.key}`} className="fin-cover-note">
            {o.note}
          </p>
        </div>
      ))}
      <div className="fin-cover-way">
        <p className="fin-cover-name">Spend less this payday</p>
        <p className="fin-cover-note">Lower upkeep or transport for this payday only.</p>
        <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onChangeSplit}>
          Lower spending
        </button>
      </div>
    </section>
  );
}
