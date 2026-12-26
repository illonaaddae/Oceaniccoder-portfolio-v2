// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { Invalid } = require("./adminData");
const { LINKS_PAGE_KEY, validateLinksPage, publicLinksPage } = require("./linksPage");

const item = (over = {}) => ({
  id: "instagram",
  title: "Instagram",
  url: "https://www.instagram.com/illonaaddae/",
  subtitle: "",
  size: "full",
  visible: true,
  ...over,
});
const socials = (over = {}) => ({
  id: "socials",
  kind: "section",
  title: "Socials",
  visible: true,
  layout: "cards",
  items: [item()],
  ...over,
});
const blog = { id: "blog", kind: "block", block: "blog", title: "Latest post", visible: true };
const page = (over = {}) => ({
  version: 1,
  bio: "Software engineer.",
  featuredId: "instagram",
  header: { style: "round", photoUrl: "" },
  sections: [socials(), blog],
  ...over,
});
const check = (over) => validateLinksPage(JSON.stringify(page(over)));
const withItem = (over) => ({ sections: [socials({ items: [item(over)] })] });

describe("validateLinksPage", () => {
  it("is stored under links_page", () => {
    expect(LINKS_PAGE_KEY).toBe("links_page");
  });

  it("accepts the starting content", () => {
    expect(check()).toEqual(page());
  });

  it.each([
    "javascript:alert(1)",
    "  javascript:alert(1)",
    "JAVASCRIPT:x",
    "data:text/html,x",
    "//evil.com",
    "/\\evil.com",
    "http://x.com",
    "https://",
    "",
  ])("refuses the link %j", (url) => {
    expect(() => check(withItem({ url }))).toThrow(Invalid);
    expect(() => check(withItem({ url }))).toThrow(/link/);
  });

  it.each(["mailto:hello@oceaniccoder.dev", "/about", "/"])("accepts the link %j", (url) => {
    expect(() => check(withItem({ url }))).not.toThrow();
  });

  it.each([
    ["an 81-character title", withItem({ title: "a".repeat(81) })],
    ["an 81-character section title", { sections: [socials({ title: "a".repeat(81) })] }],
    ["a 121-character subtitle", withItem({ subtitle: "a".repeat(121) })],
    ["a 401-character bio", { bio: "a".repeat(401) }],
    [
      "31 sections",
      {
        featuredId: null,
        sections: Array.from({ length: 31 }, (_, i) => ({ ...blog, id: `${i}` })),
      },
    ],
    ["51 items", { sections: [socials({ items: Array.from({ length: 51 }, () => item()) })] }],
    ["a featuredId that matches no item", { featuredId: "nope" }],
    ["an image that isn't https", withItem({ imageUrl: "http://x" })],
    ["another version", { version: 2 }],
    ["an unknown block", { featuredId: null, sections: [{ ...blog, block: "shop" }] }],
    ["an unknown size", withItem({ size: "tiny" })],
    ["a missing visible flag", withItem({ visible: undefined })],
    ["sections that aren't a list", { sections: {} }],
  ])("refuses %s", (_, over) => {
    expect(() => check(over)).toThrow(Invalid);
  });

  it.each(["Insta gram", "UPPER", "a".repeat(41)])("refuses the id %j", (id) => {
    expect(() => check({ featuredId: null, ...withItem({ id }) })).toThrow(Invalid);
    expect(() => check({ featuredId: null, sections: [socials({ id })] })).toThrow(Invalid);
  });

  it("accepts a 40-character id with digits, - and _", () => {
    const id = `a-1_${"b".repeat(36)}`;
    expect(() => check({ featuredId: id, ...withItem({ id }) })).not.toThrow();
  });

  it.each(["{nope", "null", "[]", undefined])("refuses the value %j", (value) => {
    expect(() => validateLinksPage(value)).toThrow(Invalid);
  });

  it("accepts an empty or https image", () => {
    expect(() => check(withItem({ imageUrl: "" }))).not.toThrow();
    expect(() => check(withItem({ imageUrl: "https://x.com/a.png" }))).not.toThrow();
  });

  it("saves a missing header as the round photo", () => {
    expect(check({ header: undefined }).header).toEqual({ style: "round", photoUrl: "" });
  });

  it("keeps a hero header and trims its photo address", () => {
    const header = { style: "hero", photoUrl: "  https://x.test/p.webp  " };
    expect(check({ header }).header).toEqual({ style: "hero", photoUrl: "https://x.test/p.webp" });
  });

  it.each([
    ["an unknown style", { style: "banner", photoUrl: "" }],
    ["no style", { photoUrl: "" }],
    ["an http photo", { style: "hero", photoUrl: "http://x" }],
    ["a javascript photo", { style: "hero", photoUrl: "javascript:x" }],
    ["a photo that isn't text", { style: "hero", photoUrl: null }],
    ["a header that isn't an object", "hero"],
    ["a null header", null],
  ])("refuses %s in the header", (_, header) => {
    expect(() => check({ header })).toThrow(Invalid);
  });

  it("caps an icon name at 40 characters", () => {
    expect(check(withItem({ icon: "i".repeat(40) })).sections[0].items[0].icon).toHaveLength(40);
    expect(() => check(withItem({ icon: "i".repeat(41) }))).toThrow(Invalid);
  });

  it("drops unknown keys", () => {
    const result = check({ ...withItem({ note: "x" }), extra: true });
    expect(result).not.toHaveProperty("extra");
    expect(result.sections[0].items[0]).not.toHaveProperty("note");
  });
});

describe("publicLinksPage", () => {
  const visible = (over) => JSON.parse(publicLinksPage(JSON.stringify(page(over))));

  it("drops a hidden item and clears featuredId when it was featured", () => {
    const result = visible({
      sections: [
        socials({ items: [item({ visible: false }), item({ id: "tiktok", title: "TikTok" })] }),
      ],
    });
    expect(result.sections[0].items.map((i) => i.id)).toEqual(["tiktok"]);
    expect(result.featuredId).toBeNull();
  });

  it("drops a hidden section even when its items are visible", () => {
    const result = visible({ sections: [socials({ visible: false }), blog] });
    expect(result.sections).toEqual([blog]);
    expect(result.featuredId).toBeNull();
    expect(JSON.stringify(result)).not.toContain("instagram");
  });

  it("keeps a featured item that is shown", () => {
    expect(visible()).toEqual(page());
  });

  it("sends only the known fields", () => {
    const note = "private";
    const result = visible({
      note,
      sections: [socials({ note, items: [item({ note })] }), { ...blog, note }],
    });
    expect(result).toEqual(page());
  });

  it("sends the header without unknown keys", () => {
    const header = { style: "hero", photoUrl: "https://x.test/p.webp" };
    expect(visible({ header: { ...header, note: "private" } }).header).toEqual(header);
  });

  it("never sends items on a block", () => {
    const items = [item({ url: "javascript:alert(1)" })];
    const result = visible({ featuredId: null, sections: [{ ...blog, items }] });
    expect(result.sections).toEqual([blog]);
  });

  // A row saved before validation can hold anything: none of it reaches href or src.
  it.each(["javascript:alert(1)", "//evil.com", "http://x.com", "https://", "", 42, undefined])(
    "drops an item whose link is %j",
    (url) => {
      const result = visible({
        featuredId: null,
        sections: [socials({ items: [item({ url }), item({ id: "tiktok", title: "TikTok" })] })],
      });
      expect(result.sections[0].items.map((i) => i.id)).toEqual(["tiktok"]);
    },
  );

  it("keeps https, mailto and site links, trimmed", () => {
    const items = [
      item({ url: " https://x.test/a " }),
      item({ id: "mail", url: "mailto:a@b.co" }),
      item({ id: "path", url: "/blog" }),
    ];
    const result = visible({ sections: [socials({ items })] });
    expect(result.sections[0].items.map((i) => i.url)).toEqual([
      "https://x.test/a",
      "mailto:a@b.co",
      "/blog",
    ]);
  });

  it.each(["javascript:alert(1)", "http://x.test/a.png", "data:image/png;base64,x", 7])(
    "blanks an item image of %j",
    (imageUrl) => {
      const result = visible({ sections: [socials({ items: [item({ imageUrl })] })] });
      expect(result.sections[0].items[0].imageUrl).toBe("");
    },
  );

  it("keeps an https item image", () => {
    const imageUrl = "https://x.test/a.png";
    const result = visible({ sections: [socials({ items: [item({ imageUrl })] })] });
    expect(result.sections[0].items[0].imageUrl).toBe(imageUrl);
  });

  it.each(["javascript:alert(1)", "http://x.test/p.webp", null])(
    "blanks a header photo of %j",
    (photoUrl) => {
      expect(visible({ header: { style: "hero", photoUrl } }).header).toEqual({
        style: "hero",
        photoUrl: "",
      });
    },
  );

  it("drops items that aren't objects", () => {
    const result = visible({
      featuredId: null,
      sections: [socials({ items: [null, "x", item({ id: "tiktok" })] })],
    });
    expect(result.sections[0].items.map((i) => i.id)).toEqual(["tiktok"]);
  });

  it("sends null for invalid JSON", () => {
    expect(publicLinksPage("{nope")).toBe("null");
  });

  it("sends null, not its fields, when the value isn't a links page", () => {
    expect(publicLinksPage(JSON.stringify({ secret: "x", sections: "nope" }))).toBe("null");
    expect(publicLinksPage(JSON.stringify({ secret: "x" }))).toBe("null");
    expect(publicLinksPage("null")).toBe("null");
  });
});
