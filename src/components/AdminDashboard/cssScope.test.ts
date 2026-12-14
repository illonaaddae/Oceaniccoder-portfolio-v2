import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The dashboard and the public site share one stylesheet scope (.rd). Once the
// site's page CSS has loaded (any visit to the site first), a class both define
// takes whichever rule loads last: the dashboard's project names once rendered
// at the site's 80px page-title size. Each side keeps its own class names.
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cssFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? cssFiles(p) : p.endsWith(".css") ? [p] : [];
  });
/** Classes a file styles as `.rd .name` (the shared page scope). */
const scoped = (files: string[]) => {
  const out = new Map<string, string>();
  for (const f of files) {
    const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/\.rd\s+\.([a-zA-Z][\w-]*)/g)) out.set(m[1], f);
  }
  return out;
};
// Shared on purpose: the site's buttons, which the dashboard reuses and tunes.
const SHARED = new Set(["rd-btn", "rd-btn-primary", "rd-btn-secondary"]);

describe("dashboard styles", () => {
  it("don't reuse a class the public site's pages style", () => {
    const dash = scoped(cssFiles(join(SRC, "components", "AdminDashboard")));
    const site = scoped(cssFiles(join(SRC, "redesign")));
    const clashes = [...dash.keys()].filter((c) => site.has(c) && !SHARED.has(c));
    expect(clashes).toEqual([]);
  });
});
