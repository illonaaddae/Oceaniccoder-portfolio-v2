import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import PageMeta from "./PageMeta";
import { PERSON } from "./data";
import { PAGES, absoluteImage, pageTitle, personJsonLd, plainDescription } from "./seo";

const head = () => document.head;
const meta = (key: string) =>
  head().querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute("content");
const canonicals = () => head().querySelectorAll('link[rel="canonical"]');

afterEach(cleanup);

describe("PageMeta", () => {
  it("sets the title, description, canonical, Open Graph and X card for a page", async () => {
    render(
      <HelmetProvider>
        <PageMeta {...PAGES.about} />
      </HelmetProvider>,
    );

    await waitFor(() => expect(document.title).toBe("About · Illona Addae"));
    expect(canonicals()).toHaveLength(1);
    expect(canonicals()[0]).toHaveAttribute("href", "https://oceaniccoder.dev/about");
    expect(meta("description")).toBe(PAGES.about.description);
    expect(meta("og:title")).toBe("About · Illona Addae");
    expect(meta("og:description")).toBe(PAGES.about.description);
    expect(meta("og:url")).toBe("https://oceaniccoder.dev/about");
    expect(meta("og:image")).toBe("https://oceaniccoder.dev/og-image.png");
    expect(meta("og:type")).toBe("website");
    expect(meta("twitter:card")).toBe("summary_large_image");
    expect(meta("twitter:title")).toBe("About · Illona Addae");
    expect(meta("twitter:description")).toBe(PAGES.about.description);
    expect(meta("twitter:image")).toBe("https://oceaniccoder.dev/og-image.png");
  });

  it("gives the home page the bare domain as its address", async () => {
    render(
      <HelmetProvider>
        <PageMeta {...PAGES.home} />
      </HelmetProvider>,
    );
    await waitFor(() => expect(canonicals()).toHaveLength(1));
    expect(canonicals()[0]).toHaveAttribute("href", "https://oceaniccoder.dev/");
    expect(document.title).toBe("Illona Addae, software engineer in Accra");
  });

  it("uses a page's own share image and type when it has them", async () => {
    render(
      <HelmetProvider>
        <PageMeta
          title="A post"
          description="About a thing."
          path="/blog/a-post"
          image="https://example.blob.core.windows.net/media/cover.webp"
          type="article"
        />
      </HelmetProvider>,
    );
    await waitFor(() =>
      expect(meta("og:image")).toBe("https://example.blob.core.windows.net/media/cover.webp"),
    );
    expect(meta("twitter:image")).toBe("https://example.blob.core.windows.net/media/cover.webp");
    expect(meta("og:type")).toBe("article");
  });
});

describe("seo helpers", () => {
  // Results cut descriptions by width, at about 155 to 165 characters; home's
  // is its hero lede word for word (162).
  it("keeps every page title within 60 characters and description within 165", () => {
    for (const page of Object.values(PAGES)) {
      expect(page.title.length, page.title).toBeLessThanOrEqual(60);
      expect(page.description.length, page.title).toBeLessThanOrEqual(165);
      expect(page.path.startsWith("/"), page.title).toBe(true);
    }
  });

  it("ends a post title with her name only while it fits in 60 characters", () => {
    expect(pageTitle("The Command That Saved Me")).toBe("The Command That Saved Me · Illona Addae");
    const long = "I went looking for GADS 2026. Here's what I actually found.";
    expect(pageTitle(long)).toBe(long);
  });

  it("makes a site image address absolute and falls back to the share card", () => {
    expect(absoluteImage("/redesign/waw-desktop-light.webp")).toBe(
      "https://oceaniccoder.dev/redesign/waw-desktop-light.webp",
    );
    expect(absoluteImage("https://cdn.example/x.webp")).toBe("https://cdn.example/x.webp");
    expect(absoluteImage(undefined)).toBe("https://oceaniccoder.dev/og-image.png");
    expect(absoluteImage("not a url")).toBe("https://oceaniccoder.dev/og-image.png");
  });
});

describe("personJsonLd", () => {
  it("describes her with facts already on the site", () => {
    const person = JSON.parse(personJsonLd());
    expect(person).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Illona Addae",
      jobTitle: "Software engineer",
      url: "https://oceaniccoder.dev/",
      image: PERSON.photos.headshot,
      sameAs: [PERSON.github, PERSON.linkedin, PERSON.x, PERSON.instagram],
    });
  });

  it("can't close its script tag early", () => {
    expect(personJsonLd()).not.toContain("<");
  });
});

describe("plainDescription", () => {
  it("turns a markdown excerpt into one plain line", () => {
    expect(
      plainDescription(
        "2025 wasn’t a loud year.  \nIt wasn’t flashy.  \nBut it was *foundational*.\n\nThis was the year I stopped just *learning* tech  and started **living it**.\n",
      ),
    ).toBe(
      "2025 wasn’t a loud year. It wasn’t flashy. But it was foundational. This was the year I stopped just learning tech and started living it.",
    );
    expect(plainDescription("See [the docs](https://x.dev) and `git reflog`.")).toBe(
      "See the docs and git reflog.",
    );
  });

  it("ends a long excerpt at a word, within 160 characters", () => {
    const long = "word ".repeat(60);
    const out = plainDescription(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("word…")).toBe(true);
  });
});
