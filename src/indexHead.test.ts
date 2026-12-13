import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PAGES, SHARE_IMAGE } from "./redesign/seo";
import { dropStaticHead } from "./utils/staticHead";

// index.html as served: what link previews read, since they don't run scripts.
const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const parsed = new window.DOMParser().parseFromString(html, "text/html");
const content = (selector: string) => parsed.head.querySelector(selector)?.getAttribute("content");

describe("index.html head", () => {
  it("carries the home page's title, description and share card", () => {
    expect(parsed.title).toBe(PAGES.home.title);
    expect(content('meta[name="description"]')).toBe(PAGES.home.description);
    expect(content('meta[property="og:title"]')).toBe(PAGES.home.title);
    expect(content('meta[property="og:description"]')).toBe(PAGES.home.description);
    expect(content('meta[property="og:url"]')).toBe("https://oceaniccoder.dev/");
    expect(content('meta[property="og:image"]')).toBe(SHARE_IMAGE);
    expect(content('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(content('meta[name="twitter:title"]')).toBe(PAGES.home.title);
    expect(content('meta[name="twitter:description"]')).toBe(PAGES.home.description);
    expect(content('meta[name="twitter:image"]')).toBe(SHARE_IMAGE);
  });

  // The site's fonts are self-hosted (src/redesign/redesign.css); only the
  // dashboard loads Google Fonts, from AppShell.
  it("contacts no font host: no Google Fonts link or preconnect", () => {
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it("has no canonical: each page sets its own", () => {
    expect(parsed.head.querySelector('link[rel="canonical"]')).toBeNull();
  });

  it("marks every tag a page sets itself, so the page's own replace them", () => {
    const marked = Array.from(parsed.head.querySelectorAll("[data-static-head]")).map(
      (el) => el.getAttribute("name") ?? el.getAttribute("property"),
    );
    expect(parsed.head.querySelector("title")?.hasAttribute("data-static-head")).toBe(true);
    for (const key of [
      "description",
      "og:type",
      "og:url",
      "og:title",
      "og:description",
      "og:image",
      "twitter:card",
      "twitter:title",
      "twitter:description",
      "twitter:image",
    ]) {
      expect(marked).toContain(key);
    }
  });
});

describe("dropStaticHead", () => {
  afterEach(() => {
    document.head.innerHTML = "";
  });

  it("removes index.html's page tags and keeps the rest", () => {
    document.head.innerHTML = `
      <meta name="description" content="home" data-static-head />
      <meta property="og:title" content="home" data-static-head />
      <meta name="twitter:creator" content="@illonaaddae" />
      <meta name="theme-color" content="#ffffff" />`;
    dropStaticHead();
    expect(document.head.querySelectorAll("[data-static-head]")).toHaveLength(0);
    expect(document.head.querySelector('meta[name="twitter:creator"]')).not.toBeNull();
    expect(document.head.querySelector('meta[name="theme-color"]')).not.toBeNull();
  });
});

describe("manifest.json", () => {
  const manifest = JSON.parse(readFileSync(resolve(process.cwd(), "public/manifest.json"), "utf8"));

  it("describes the site in home's words, in the page's theme colour", () => {
    expect(manifest.description).toBe(PAGES.home.description);
    expect(manifest.theme_color).toBe(content('meta[name="theme-color"]'));
  });
});
