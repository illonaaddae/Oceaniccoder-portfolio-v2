import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/* The public /links page and this dashboard tab are both loaded in one
   session (sign-in lands on the site, then moves to the dashboard), so their
   stylesheets must not style the same class names. Only the redesign's root
   class is shared on purpose. */
const SHARED_ROOTS = new Set(["rd"]);

function classSelectors(path: string): Set<string> {
  const css = readFileSync(resolve(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const names = new Set<string>();
  for (const [, prelude] of css.matchAll(/([^{};]+)\{/g)) {
    if (prelude.trim().startsWith("@")) continue;
    for (const [, name] of prelude.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) names.add(name);
  }
  return names;
}

describe("links page and Links tab styles", () => {
  it("share no class selectors", () => {
    const page = classSelectors("src/redesign/links/links.css");
    const tab = classSelectors("src/components/AdminDashboard/tabs/Links/links.css");
    expect(page.size).toBeGreaterThan(20);
    expect(tab.size).toBeGreaterThan(20);
    const both = [...page].filter((name) => tab.has(name) && !SHARED_ROOTS.has(name));
    expect(both).toEqual([]);
  });
});
