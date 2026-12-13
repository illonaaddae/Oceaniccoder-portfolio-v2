import { afterEach, describe, expect, it, vi } from "vitest";
import { PERSON } from "./data";
import { CASES, PAGES, pageTitle, personJsonLd, plainDescription } from "./seo";

// What search results show: Google cuts titles near 60 characters and
// descriptions near 160, so each page's own words must fit.
describe("seo PAGES", () => {
  it.each(Object.entries(PAGES))("%s fits in a search result", (_key, seo) => {
    expect(seo.title.length, seo.title).toBeLessThanOrEqual(60);
    expect(seo.description.length, seo.description).toBeLessThanOrEqual(165);
    expect(seo.description.trim()).toBe(seo.description);
    expect(seo.path.startsWith("/")).toBe(true);
    expect(seo.path.startsWith("//")).toBe(false);
  });

  it("gives each page its own path and title", () => {
    const pages = Object.values(PAGES);
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
  });

  it.each(Object.entries(CASES))("case study %s has a short description", (_slug, c) => {
    expect(c.description.length).toBeLessThanOrEqual(165);
    expect(c.image.startsWith("https://")).toBe(true);
  });
});

describe("pageTitle", () => {
  it("adds her name when the whole title fits in 60 characters", () => {
    expect(pageTitle("Notes")).toBe(`Notes · ${PERSON.name}`);
  });

  it("keeps a title of exactly 60 characters with her name", () => {
    const name = "x".repeat(60 - ` · ${PERSON.name}`.length);
    expect(pageTitle(name)).toHaveLength(60);
    expect(pageTitle(name)).toBe(`${name} · ${PERSON.name}`);
  });

  it("drops her name when it would pass 60 characters", () => {
    const name = "x".repeat(61 - ` · ${PERSON.name}`.length);
    expect(pageTitle(name)).toBe(name);
  });
});

describe("plainDescription", () => {
  it("strips markdown marks, links, headings, quotes and line breaks", () => {
    expect(
      plainDescription(
        "# Title\n> A **bold** and `code` [link](https://x.y) ![img](/a.png)\n\nend",
      ),
    ).toBe("Title A bold and code link img end");
  });

  it("keeps a description of 160 characters or fewer whole", () => {
    const text = "word ".repeat(32).trim(); // 159 characters
    expect(plainDescription(text)).toBe(text);
  });

  it("cuts a longer one at a word with an ellipsis, within 160 characters", () => {
    const text = `${"lorem ipsum, ".repeat(20)}end`;
    const out = plainDescription(text);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/[\s,.;:]…$/);
    expect(text.startsWith(out.slice(0, -1))).toBe(true);
  });
});

describe("personJsonLd", () => {
  afterEach(() => {
    vi.doUnmock("./data");
    vi.resetModules();
  });

  it("is schema.org Person JSON for the site's owner", () => {
    const data = JSON.parse(personJsonLd());
    expect(data["@type"]).toBe("Person");
    expect(data.name).toBe(PERSON.name);
    expect(data.jobTitle).toBe(PERSON.role);
    expect(data.url).toBe("https://oceaniccoder.dev/");
  });

  it('escapes "<" so the text can never close its script tag', async () => {
    vi.resetModules();
    vi.doMock("./data", async (importOriginal) => {
      const actual = await importOriginal<typeof import("./data")>();
      return { ...actual, PERSON: { ...actual.PERSON, name: "</script><script>alert(1)" } };
    });
    const { personJsonLd: withTag } = await import("./seo");
    const out = withTag();
    expect(out).not.toContain("<");
    expect(out).toContain("\\u003c/script>");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)");
  });
});
