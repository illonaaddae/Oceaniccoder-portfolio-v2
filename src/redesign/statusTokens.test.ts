import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The dashboard's status colours must stay readable as text (WCAG 1.4.3,
// 4.5:1) on the page and on side panels, in both themes.
const css = readFileSync(resolve(process.cwd(), "src/redesign/redesign.css"), "utf8");

function block(mode: "light" | "dark") {
  const start = css.indexOf(`.rd[data-niche="code"][data-mode="${mode}"] {`);
  return css.slice(start, css.indexOf("\n}", start));
}
function token(mode: "light" | "dark", name: string) {
  const m = block(mode).match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`--${name} missing in ${mode}`);
  return m[1];
}
function lum(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("status tokens", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const name of ["ok", "warn", "danger"]) {
      for (const bg of ["bg", "surface"]) {
        it(`--${name} is 4.5:1 or more on --${bg} (${mode})`, () => {
          expect(ratio(token(mode, name), token(mode, bg))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});
