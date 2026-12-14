// The payday drawn as money moving: the salary on the left splits into a
// band per line, as wide as its share. The drawing is decorative; the lines
// beside it are a real list with every figure. On a phone the drawing
// becomes one split bar above the list.
import { cedis } from "../ui";
import type { FlowLine } from "./flowLines";

/** Each branch's row, in px; the drawing is as tall as the list. */
const ROW = 64;
/** The share of the drawing's height the bands take together. */
const FILL = 0.62;
const WIDTH = 400;
const BAR = 8;

export function PaydayFlow({
  lines,
  salaryMinor,
  source,
}: {
  lines: FlowLine[];
  salaryMinor: number;
  /** Under the salary, such as "25 Dec". */
  source: string;
}) {
  const height = Math.max(lines.length, 1) * ROW;
  const total = Math.max(
    salaryMinor,
    lines.reduce((a, l) => a + l.amountMinor, 0),
    1,
  );
  const thick = lines.map((l) =>
    Math.min(ROW - 12, Math.max(4, (l.amountMinor / total) * height * FILL)),
  );
  const stack = thick.reduce((a, t) => a + t, 0);
  let y = (height - stack) / 2;
  const bands = lines.map((l, i) => {
    const top = y;
    y += thick[i];
    const center = i * ROW + ROW / 2;
    const rTop = center - thick[i] / 2;
    const mid = WIDTH / 2;
    const d = [
      `M ${BAR} ${top}`,
      `C ${mid} ${top}, ${mid} ${rTop}, ${WIDTH - BAR} ${rTop}`,
      `L ${WIDTH - BAR} ${rTop + thick[i]}`,
      `C ${mid} ${rTop + thick[i]}, ${mid} ${top + thick[i]}, ${BAR} ${top + thick[i]}`,
      "Z",
    ].join(" ");
    return { key: l.key, kind: l.kind, d, rTop, t: thick[i] };
  });
  const stackTop = (height - stack) / 2;

  return (
    <div className="fin-flow">
      <div className="fin-flow-source">
        <span className="fin-flow-source-label">Salary</span>
        <span className="fin-flow-source-value">{cedis(salaryMinor).replace(/\.00$/, "")}</span>
        <span className="fin-flow-source-sub">{source}</span>
      </div>
      <svg
        className="fin-flow-svg"
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        style={{ height }}
        aria-hidden="true"
        focusable="false"
      >
        <rect className="fin-flow-bar" x={0} y={stackTop} width={BAR} height={stack} rx={3} />
        {bands.map((b) => (
          <g key={b.key} data-kind={b.kind}>
            <path className="fin-flow-band" d={b.d} />
            <rect
              className="fin-flow-node"
              x={WIDTH - BAR}
              y={b.rTop}
              width={BAR}
              height={b.t}
              rx={3}
            />
          </g>
        ))}
      </svg>
      {/* On a phone, the same shares as one bar. */}
      <div className="fin-flow-strip" aria-hidden="true">
        {lines.map((l) => (
          <span key={l.key} data-kind={l.kind} style={{ flexGrow: Math.max(l.amountMinor, 1) }} />
        ))}
      </div>
      <ul className="fin-flow-list" aria-label="This payday's split">
        {lines.map((l) => (
          <li key={l.key} data-kind={l.kind}>
            <span className="fin-flow-name">{l.label}</span>
            <span className="fin-flow-amount">{cedis(l.amountMinor)}</span>
            {l.sub && <span className="fin-flow-sub">{l.sub}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
