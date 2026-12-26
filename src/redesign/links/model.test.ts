import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { DEFAULT_LINKS_PAGE, isAllowedLink, isHttpsUrl, newId, parseLinksPage } from "./model";

const require = createRequire(import.meta.url);
const { validateLinksPage } = require("../../../api/shared/linksPage");

const ROUND = { style: "round", photoUrl: "" };
const socials = DEFAULT_LINKS_PAGE.sections[0];

describe("DEFAULT_LINKS_PAGE", () => {
  it("has the socials in order, Instagram featured", () => {
    if (socials.kind !== "section") throw new Error("socials must hold items");
    expect(socials.items.map((i) => i.id)).toEqual([
      "instagram",
      "linkedin",
      "youtube",
      "tiktok",
      "github",
      "x",
    ]);
    expect(socials.items.filter((i) => i.size === "half").map((i) => i.id)).toEqual([
      "github",
      "x",
    ]);
    expect(DEFAULT_LINKS_PAGE.featuredId).toBe("instagram");
    expect(DEFAULT_LINKS_PAGE.header).toEqual(ROUND);
  });

  it("orders the sections and passes the server check unchanged", () => {
    expect(DEFAULT_LINKS_PAGE.sections.map((s) => s.id)).toEqual([
      "socials",
      "message",
      "blog",
      "website",
      "more",
    ]);
    expect(validateLinksPage(JSON.stringify(DEFAULT_LINKS_PAGE))).toEqual(DEFAULT_LINKS_PAGE);
  });
});

describe("parseLinksPage", () => {
  it.each([
    null,
    undefined,
    "",
    "{",
    "null",
    "[]",
    '{"version":2}',
    '{"version":1}',
    '{"version":2,"sections":[]}',
  ])("gives the starting content for %j", (value) => {
    expect(parseLinksPage(value)).toEqual(DEFAULT_LINKS_PAGE);
  });

  const saved = { version: 1, bio: "Hi", featuredId: null, sections: [] };
  const parse = (header?: unknown) => parseLinksPage(JSON.stringify({ ...saved, header }));

  it("keeps a saved page and adds the round header when it has none", () => {
    expect(parse()).toEqual({ ...saved, header: ROUND });
  });

  it("keeps a hero header", () => {
    const header = { style: "hero", photoUrl: "https://x.test/p.webp" };
    expect(parse(header).header).toEqual(header);
  });

  it("falls back on a bad style or photo", () => {
    expect(parse({ style: "banner", photoUrl: "https://x.test/p.webp" }).header).toEqual(ROUND);
    expect(parse(null).header).toEqual(ROUND);
    expect(parse({ style: "hero", photoUrl: "javascript:x" }).header).toEqual({
      style: "hero",
      photoUrl: "",
    });
  });
});

describe("isAllowedLink", () => {
  const serverAllows = (url: string) => {
    const item = { id: "a", title: "A", url, subtitle: "", size: "full", visible: true };
    const section = { id: "s", kind: "section", title: "S", visible: true, items: [item] };
    const page = { version: 1, bio: "", featuredId: null, sections: [section] };
    try {
      validateLinksPage(JSON.stringify(page));
      return true;
    } catch {
      return false;
    }
  };

  it.each([
    ["javascript:alert(1)", false],
    ["  javascript:alert(1)", false],
    ["JAVASCRIPT:x", false],
    ["data:text/html,x", false],
    ["//evil.com", false],
    ["/\\evil.com", false],
    ["http://x.com", false],
    ["https://", false],
    ["https://a b.com", false],
    ["mailto:", false],
    ["about", false],
    ["", false],
    ["mailto:hello@oceaniccoder.dev", true],
    ["/about", true],
    ["/", true],
    ["https://x.com/illonaaddae", true],
    ["  HTTPS://x.com  ", true],
    ["MAILTO:a@b.co", true],
  ])("%j is %s, as on the server", (url, allowed) => {
    expect(isAllowedLink(url)).toBe(allowed);
    expect(serverAllows(url)).toBe(allowed);
  });
});

describe("isHttpsUrl", () => {
  const serverAllowsPhoto = (photoUrl: string) => {
    const page = {
      version: 1,
      bio: "",
      featuredId: null,
      header: { style: "round", photoUrl },
      sections: [],
    };
    try {
      validateLinksPage(JSON.stringify(page));
      return true;
    } catch {
      return false;
    }
  };

  it.each([
    ["https://oceaniccodermedia.blob.core.windows.net/media/a/b.webp", true],
    ["HTTPS://x.com/p.png", true],
    ["http://x.com/p.png", false],
    ["mailto:a@b.co", false],
    ["/images/me.png", false],
    ["//x.com/p.png", false],
    ["https://", false],
    ["javascript:alert(1)", false],
    ["data:image/png;base64,AAAA", false],
  ])("%j is %s, as on the server", (url, allowed) => {
    expect(isHttpsUrl(url)).toBe(allowed);
    expect(serverAllowsPhoto(url)).toBe(allowed);
  });
});

describe("newId", () => {
  const SLUG = /^[a-z0-9_-]{1,40}$/;

  it("numbers a taken id", () => {
    expect(newId("Instagram", new Set(["instagram"]))).toBe("instagram-2");
    expect(newId("Instagram", new Set(["instagram", "instagram-2"]))).toBe("instagram-3");
  });

  it("slugs punctuation, accents and emoji", () => {
    expect(newId("Mon Setup ✨ (2027)", new Set())).toBe("mon-setup-2027");
    expect(newId("Café déjà", new Set())).toBe("cafe-deja");
  });

  it("falls back when the title has nothing usable", () => {
    expect(newId("✨ !!", new Set())).toBe("link");
    expect(newId("", new Set(["link"]))).toBe("link-2");
  });

  it("stays within 40 characters, suffix included", () => {
    const title = "My very long tech setup title ".repeat(5);
    const first = newId(title, new Set());
    const second = newId(title, new Set([first]));
    expect(first).toMatch(SLUG);
    expect(second).toMatch(SLUG);
    expect(second.endsWith("-2")).toBe(true);
    expect(newId("a".repeat(100), new Set(["a".repeat(40)]))).toBe(`${"a".repeat(38)}-2`);
  });
});
