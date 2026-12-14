// The payday drawn as money moving: each source on the left (the salary, and
// any client payment or savings she counts) splits into a band per line, as
// wide as its share. What no source covers is hatched on the line's bar. The
// drawing is decorative; the lines beside it are a real list with every
// figure. On a phone the drawing becomes one split bar above the list.
import type React from "react";
import { useId } from "react";
import { cedis } from "../ui";
import type { Cover, CoverSource } from "./cover";

/** Each line's row, in px; the drawing is as tall as the list. */
const ROW = 64;
/** The share of the drawing's height the bands take together. */
const FILL = 0.62;
const WIDTH = 400;
const BAR = 8;
/** Space between two sources' bars on the left. */
const SOURCE_GAP = 28;

const whole = (minor: number) => cedis(minor).replace(/\.00$/, "");

export function PaydayFlow({ cover, sources }: { cover: Cover; sources: CoverSource[] }) {
  const hatch = useId();
  const { lines } = cover;
  const height = Math.max(lines.length, 1) * ROW;
  const total = Math.max(
    lines.reduce((a, l) => a + l.needMinor, 0),
    1,
  );
  const px = (minor: number) => (minor / total) * height * FILL;
  const thick = lines.map((l) => Math.min(ROW - 12, Math.max(4, px(l.needMinor))));
  // Sources show what they put in, stacked and centred on the left.
  const used = sources
    .map((s) => ({ ...s, use: cover.sourceUse.get(s.key) ?? 0 }))
    .filter((s) => s.use > 0);
  const usedThick = used.map((s) => Math.max(4, px(s.use)));
  const leftStack =
    usedThick.reduce((a, t) => a + t, 0) + SOURCE_GAP * Math.max(0, used.length - 1);
  let y = Math.max(0, (height - leftStack) / 2);
  const sourceAt = used.map((s, i) => {
    const top = y;
    y += usedThick[i] + SOURCE_GAP;
    return { ...s, top, t: usedThick[i] };
  });
  // Each source's next free point as bands are laid.
  const srcNext = new Map(sourceAt.map((s) => [s.key, s.top]));
  const mid = WIDTH / 2;
  const bands: { key: string; kind: CoverSource["kind"]; d: string }[] = [];
  const nodes = lines.map((l, i) => {
    const rTop = i * ROW + ROW / 2 - thick[i] / 2;
    const scale = thick[i] / l.needMinor;
    let next = rTop;
    for (const p of l.parts) {
      const src = sourceAt.find((s) => s.key === p.sourceKey);
      const a = srcNext.get(p.sourceKey);
      if (!src || a === undefined) continue;
      const ah = p.amountMinor * (src.t / src.use);
      const b = next;
      const bh = p.amountMinor * scale;
      srcNext.set(p.sourceKey, a + ah);
      next += bh;
      bands.push({
        key: `${p.sourceKey}-${l.key}`,
        kind: src.kind,
        d: [
          `M ${BAR} ${a}`,
          `C ${mid} ${a}, ${mid} ${b}, ${WIDTH - BAR} ${b}`,
          `L ${WIDTH - BAR} ${b + bh}`,
          `C ${mid} ${b + bh}, ${mid} ${a + ah}, ${BAR} ${a + ah}`,
          "Z",
        ].join(" "),
      });
    }
    return { line: l, rTop, t: thick[i], coveredT: next - rTop };
  });

  return (
    <div className="fin-flow">
      <div
        className="fin-flow-sources"
        style={{ "--flow-h": `${height}px` } as React.CSSProperties}
      >
        {sourceAt.map((s) => (
          <div
            key={s.key}
            className="fin-flow-source"
            data-kind={s.kind}
            style={{ "--top": `${s.top + s.t / 2}px` } as React.CSSProperties}
          >
            <span className="fin-flow-source-label">{s.label}</span>
            <span className="fin-flow-source-value">{whole(s.use)}</span>
            {s.sub && <span className="fin-flow-source-sub">{s.sub}</span>}
          </div>
        ))}
      </div>
      <svg
        className="fin-flow-svg"
        viewBox={`0 0 ${WIDTH} ${height}`}
        preserveAspectRatio="none"
        style={{ height }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <pattern
            id={`${hatch}-c`}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect className="fin-flow-hatch-bg" width="8" height="8" />
            <rect className="fin-flow-hatch-line" width="3" height="8" />
          </pattern>
          <pattern
            id={`${hatch}-u`}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect className="fin-flow-gap-line" width="2.5" height="6" />
          </pattern>
        </defs>
        {sourceAt.map((s) => (
          <rect
            key={s.key}
            className="fin-flow-bar"
            data-kind={s.kind}
            x={0}
            y={s.top}
            width={BAR}
            height={s.t}
            rx={3}
          />
        ))}
        {bands.map((b) => (
          <path
            key={b.key}
            className="fin-flow-band"
            data-kind={b.kind}
            d={b.d}
            fill={b.kind === "salary" ? undefined : `url(#${hatch}-c)`}
          />
        ))}
        {nodes.map((n) => (
          <g key={n.line.key} data-kind={n.line.kind}>
            {n.coveredT > 0 && (
              <rect
                className="fin-flow-node"
                x={WIDTH - BAR}
                y={n.rTop}
                width={BAR}
                height={n.coveredT}
                rx={3}
              />
            )}
            {n.line.uncoveredMinor > 0 && (
              <rect
                className="fin-flow-gap"
                x={WIDTH - BAR}
                y={n.rTop + n.coveredT}
                width={BAR}
                height={Math.max(2, n.t - n.coveredT)}
                rx={3}
                fill={`url(#${hatch}-u)`}
              />
            )}
          </g>
        ))}
      </svg>
      {/* On a phone, the same shares as one bar. */}
      <div className="fin-flow-strip" aria-hidden="true">
        {lines.flatMap((l) => {
          const coveredMinor = l.needMinor - l.uncoveredMinor;
          return [
            coveredMinor > 0 && (
              <span key={l.key} data-kind={l.kind} style={{ flexGrow: coveredMinor }} />
            ),
            l.uncoveredMinor > 0 && (
              <span key={`${l.key}-gap`} data-gap="" style={{ flexGrow: l.uncoveredMinor }} />
            ),
          ];
        })}
      </div>
      <ul className="fin-flow-list" aria-label="This payday's split">
        {lines.map((l) => (
          <li key={l.key} data-kind={l.kind} data-gap={l.uncoveredMinor > 0 || undefined}>
            <span className="fin-flow-name">{l.label}</span>
            <span className="fin-flow-amount">{cedis(l.needMinor)}</span>
            {l.uncoveredMinor > 0 ? (
              <span className="fin-flow-sub" data-tone="warn">
                {`${cedis(l.uncoveredMinor)} not covered`}
              </span>
            ) : (
              l.sub && <span className="fin-flow-sub">{l.sub}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
