import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// index.html's inline script (Vitest runs from the project root), run as the
// browser would before first paint.
const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const source = html.match(/<script id="data-theme-init">([\s\S]*?)<\/script>/)?.[1] ?? "";
const runAt = (path: string) => {
  window.history.pushState({}, "", path);
  new Function(source)();
};

describe("index.html theme init", () => {
  const root = document.documentElement;

  beforeEach(() => {
    root.className = "";
    root.removeAttribute("data-theme");
    // A visitor whose device is set to dark.
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({ matches: query.includes("dark"), media: query })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("is in the page", () => {
    expect(source).toContain("oc-theme-v2");
  });

  it.each(["/", "/about", "/blog/a-post", "/q/token", "/pay/INV-1"])(
    "leaves %s light before paint, even on a dark device",
    (path) => {
      runAt(path);
      expect(root).not.toHaveClass("dark");
      expect(root.hasAttribute("data-theme")).toBe(false);
    },
  );

  it.each(["/admin", "/admin/dashboard", "/dashboard"])(
    "still themes the dashboard at %s before paint",
    (path) => {
      runAt(path);
      expect(root).toHaveClass("dark");
      expect(root).toHaveAttribute("data-theme", "dark");
    },
  );

  it("does not treat a page that merely starts with admin as the dashboard", () => {
    runAt("/administrator");
    expect(root).not.toHaveClass("dark");
  });

  it("follows the dashboard's saved light theme", () => {
    localStorage.setItem("oc-theme-v2", "light");
    runAt("/admin/dashboard");
    expect(root).not.toHaveClass("dark");
    expect(root).toHaveAttribute("data-theme", "light");
  });
});
