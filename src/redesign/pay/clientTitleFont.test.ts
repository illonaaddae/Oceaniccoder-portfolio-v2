import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Client pages (quote, invoice, receipt, plan) set their titles and amounts in
// Fraunces (Illona, 2026-12-19); the rest of the site keeps Geist. jsdom can't
// load fonts, so these pin the rules in the CSS.
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (path: string) =>
  readFileSync(join(HERE, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the first rule whose selector list is exactly `selector`. */
function body(css: string, selector: string): string {
  for (const m of css.matchAll(/([^{}]+){([^{}]*)}/g)) {
    const sel = m[1].split(";").pop() ?? "";
    if (sel.replace(/\s+/g, " ").trim() === selector) return m[2];
  }
  throw new Error(`no rule for ${selector}`);
}

const pay = read("pay.css");
const quote = read("quote.css");
const paid = read("paid.css");
const receipt = read("receipt.css");
const farewell = read("../plan/farewell.css");
const site = read("../redesign.css");

describe("client page title font", () => {
  it("loads Fraunces with optical sizes from the client page styles", () => {
    expect(pay).toMatch(/@import\s+"@fontsource-variable\/fraunces\/opsz\.css";/);
  });

  it("defines --font-doc as Fraunces on client pages", () => {
    expect(body(pay, ".rd.code.pay")).toMatch(
      /--font-doc:\s*"Fraunces Variable",\s*Georgia,\s*serif;/,
    );
  });

  it.each([
    [".rd.code.pay .pay-h1", pay],
    [".rd.code.pay .pay-bill-amount", pay],
    [".rd.code.pay .pay-done-title", pay],
    [".rd.code.pay .pay-ps-title", pay],
    [".rd.code.pay .pay-ps-amount", pay],
    [".rd.code.pay.qt .qt-h2", quote],
    [".rd.code.pay.qt .qt-plans h3", quote],
    [".rd.code.pay.qt .qt-decide-title", quote],
    [".rd.code.pay.qt .qt-signed-name", quote],
    [".rd.code.pay.qt .qt-sign-name", quote],
    [".rd.code.pay .pm-slip-title", paid],
    [".rd.code.pay .pl-bye-title", farewell],
  ])("sets %s in the document font", (selector, css) => {
    expect(body(css, selector)).toMatch(/font:[^;]*var\(--font-doc\)/);
  });

  it.each([
    [".rd.code.pay .pay-card-brand", pay],
    [".rd.code.pay .rc-mark", receipt],
  ])("keeps the oceaniccoder wordmark %s in the site font", (selector, css) => {
    expect(body(css, selector)).toMatch(/font:[^;]*var\(--font-display\)/);
  });

  it("leaves the rest of the site on Geist", () => {
    expect(body(site, ".rd")).toMatch(/--font-display:\s*"Geist Variable"/);
    expect(site).not.toMatch(/Fraunces/);
  });
});
