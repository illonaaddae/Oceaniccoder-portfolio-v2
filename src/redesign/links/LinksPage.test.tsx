import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import type { BlogPost } from "@/types";
import { PERSON } from "../data";
import { DEFAULT_LINKS_PAGE, type LinkSection, type LinksPage } from "./model";

const getPublicLinksPage = vi.fn<() => Promise<LinksPage>>();
vi.mock("@/services/api/linksPage", () => ({
  getPublicLinksPage: () => getPublicLinksPage(),
}));
const listRows = vi.fn();
vi.mock("@/services/api/dataApi", () => ({
  listRows: (...args: unknown[]) => listRows(...args),
}));
const trackEvent = vi.fn();
vi.mock("@/utils/analytics/tracker", () => ({
  trackEvent: (...args: unknown[]) => trackEvent(...args),
}));

import LinksPageView from "./LinksPage";

const POST: Partial<BlogPost> = {
  $id: "p1",
  title: "Applying for funded programmes this season",
  slug: "applying-for-funded-programmes",
  category: "Opportunities",
  readTime: "6 min read",
  publishedAt: "2026-12-13T09:00:00.000Z",
  image: "https://example.com/cover.png",
  published: true,
};

const open = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/links"]}>
        <LinksPageView />
      </MemoryRouter>
    </HelmetProvider>,
  );

/** A copy of the starting content with some of it changed. */
const pageWith = (change: Partial<LinksPage>): LinksPage => ({ ...DEFAULT_LINKS_PAGE, ...change });
/** Her photo in the header (round or hero). Its alt is empty: the h1 names her. */
const headerPhoto = () => document.querySelector<HTMLImageElement>(".lk-profile img");

beforeEach(() => {
  getPublicLinksPage.mockReset().mockResolvedValue(DEFAULT_LINKS_PAGE);
  listRows.mockReset().mockResolvedValue({ documents: [POST], total: 1 });
  trackEvent.mockReset();
});

describe("LinksPage", () => {
  it("has one h1 with her name, and her role and city from PERSON", async () => {
    open();
    expect(await screen.findByText(`${PERSON.role} · ${PERSON.city}`)).toBeInTheDocument();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("Illona Addae");
    expect(screen.getByText("Software engineer · Accra")).toBeInTheDocument();
  });

  it("lists the socials in the starting order, opening outside links in a new tab", async () => {
    open();
    await waitFor(() => expect(getPublicLinksPage).toHaveBeenCalled());
    const names = ["Instagram", "LinkedIn", "YouTube", "TikTok", "GitHub", "X"];
    const links = names.map((name) => screen.getByRole("link", { name: new RegExp(`^${name} `) }));
    for (let i = 1; i < links.length; i++) {
      expect(
        links[i - 1].compareDocumentPosition(links[i]) & document.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    const instagram = links[0];
    expect(instagram).toHaveAttribute("href", "https://www.instagram.com/illonaaddae/");
    expect(instagram).toHaveAttribute("target", "_blank");
    expect(instagram.getAttribute("rel")).toContain("noopener");
  });

  it("counts a tap on LinkedIn by its id", async () => {
    open();
    await userEvent.click(screen.getByRole("link", { name: /^LinkedIn / }));
    expect(trackEvent).toHaveBeenCalledWith("link_tap", "linkedin");
  });

  it("leaves out a hidden section", async () => {
    getPublicLinksPage.mockResolvedValue(
      pageWith({
        sections: DEFAULT_LINKS_PAGE.sections.map((s) =>
          s.id === "more" ? { ...s, visible: false } : s,
        ),
      }),
    );
    open();
    await waitFor(() => expect(screen.queryByText("About me")).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: /^Instagram / })).toBeInTheDocument();
  });

  describe("the blog block", () => {
    it("shows the newest published post and a link to all posts", async () => {
      listRows.mockResolvedValue({
        documents: [
          { ...POST, $id: "d", slug: "a-draft", title: "A draft", published: false },
          POST,
        ],
        total: 2,
      });
      open();
      const title = await screen.findByText(POST.title as string);
      expect(title.closest("a")).toHaveAttribute("href", `/blog/${POST.slug}`);
      expect(screen.queryByText("A draft")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "All posts" })).toHaveAttribute("href", "/blog");
      expect(screen.getByText(/Opportunities · 6 min read/)).toBeInTheDocument();
      expect(listRows).toHaveBeenCalledWith("blog_posts", {
        orderBy: "publishedAt",
        dir: "desc",
        limit: 1,
      });
    });

    it("drops only the blog block when the posts can't be read", async () => {
      listRows.mockRejectedValue(new Error("offline"));
      open();
      await waitFor(() =>
        expect(
          screen.queryByRole("heading", { name: "Latest on my blog" }),
        ).not.toBeInTheDocument(),
      );
      expect(screen.getByRole("link", { name: /^Instagram / })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "My website" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /About me/ })).toBeInTheDocument();
    });
  });

  it("links the website block home, with three project screenshots", async () => {
    open();
    await waitFor(() => expect(getPublicLinksPage).toHaveBeenCalled());
    const site = screen.getByRole("link", { name: /oceaniccoder\.dev.*My projects/ });
    expect(site).toHaveAttribute("href", "/");
    expect(site.querySelectorAll("img")).toHaveLength(3);
  });

  it("never says she is taking clients or available", async () => {
    open();
    await screen.findByText(POST.title as string);
    expect(document.body.textContent).not.toMatch(/taking client|available for/i);
  });

  it("still shows the starting content when the saved page fails to load", async () => {
    getPublicLinksPage.mockRejectedValue(new Error("down"));
    open();
    await waitFor(() => expect(getPublicLinksPage).toHaveBeenCalled());
    expect(screen.getByRole("link", { name: /^Instagram / })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Illona Addae");
  });

  it("skips broken items, defaults the layout to cards, and falls back to a link icon", async () => {
    const odd = {
      id: "odd",
      kind: "section",
      title: "My tech setup",
      visible: true,
      items: [
        { id: "nourl", title: "No link", subtitle: "", size: "full", visible: true },
        {
          id: "desk",
          title: "My desk",
          url: "https://example.com/desk",
          subtitle: "",
          icon: "made-up",
          size: "full",
          visible: true,
        },
        {
          id: "hid",
          title: "Hidden one",
          url: "https://example.com/h",
          subtitle: "",
          size: "full",
          visible: false,
        },
      ],
    } as unknown as LinkSection;
    getPublicLinksPage.mockResolvedValue(
      pageWith({ sections: [...DEFAULT_LINKS_PAGE.sections, odd] }),
    );
    open();
    const desk = await screen.findByRole("link", { name: /My desk/ });
    expect(desk).toHaveClass("lk-card");
    expect(desk.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText("No link")).not.toBeInTheDocument();
    expect(screen.queryByText("Hidden one")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My tech setup" })).toBeInTheDocument();
  });

  it("leaves out a section whose title isn't text and blanks a subtitle that isn't", async () => {
    const badTitle = {
      id: "bad",
      kind: "section",
      title: { text: "Object title" },
      visible: true,
      items: [
        {
          id: "inbad",
          title: "Inside bad",
          url: "https://example.com/bad",
          subtitle: "",
          size: "full",
          visible: true,
        },
      ],
    } as unknown as LinkSection;
    const badSub = {
      id: "sub",
      kind: "section",
      title: "Reading",
      visible: true,
      items: [
        {
          id: "book",
          title: "A book",
          url: "https://example.com/book",
          subtitle: { text: "Object subtitle" },
          size: "full",
          visible: true,
        },
      ],
    } as unknown as LinkSection;
    getPublicLinksPage.mockResolvedValue(
      pageWith({ sections: [...DEFAULT_LINKS_PAGE.sections, badTitle, badSub] }),
    );
    open();
    const book = await screen.findByRole("link", { name: /A book/ });
    expect(book.querySelector(".lk-card-sub")).toBeNull();
    expect(screen.queryByText("Inside bad")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reading" })).toBeInTheDocument();
  });

  it("lists cards as list items, half cards in one column, photos sized to their tile", async () => {
    const item = (id: string, size: "full" | "half", imageUrl = "") => ({
      id,
      title: `Card ${id}`,
      url: `https://example.com/${id}`,
      subtitle: "",
      imageUrl,
      size,
      visible: true,
    });
    const cards: LinkSection = {
      id: "grid",
      kind: "section",
      title: "Grid",
      visible: true,
      layout: "cards",
      items: [
        item("a", "full", "https://example.com/a.webp"),
        item("b", "half", "https://example.com/b.webp"),
        item("c", "half"),
      ],
    };
    getPublicLinksPage.mockResolvedValue(pageWith({ sections: [cards] }));
    open();
    const heading = await screen.findByRole("heading", { name: "Grid" });
    const list = within(heading.closest("section") as HTMLElement).getByRole("list");
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows.map((li) => li.classList.contains("lk-cell-half"))).toEqual([false, true, true]);
    expect(rows[0].querySelector("img")).toHaveAttribute("width", "46");
    expect(rows[0].querySelector("img")).toHaveAttribute("height", "46");
    expect(rows[1].querySelector("img")).toHaveAttribute("width", "40");
    expect(rows[1].querySelector("img")).toHaveAttribute("height", "40");
  });

  it("titles the page for search and sharing", async () => {
    open();
    await waitFor(() => expect(document.title).toBe("Illona Addae · Links"));
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://oceaniccoder.dev/links",
    );
  });

  describe("while the saved page loads", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows a quiet header skeleton, then the saved hero with no round photo first", async () => {
      let settle!: (page: LinksPage) => void;
      getPublicLinksPage.mockReturnValue(
        new Promise<LinksPage>((resolve) => {
          settle = resolve;
        }),
      );
      const { container } = open();
      expect(container.querySelector(".lk-profile-skeleton")).not.toBeNull();
      expect(container.querySelector(".lk-avatar")).toBeNull();
      expect(headerPhoto()).toBeNull();
      // Still one h1 for screen readers while the header loads.
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      // The links below already show.
      expect(screen.getByRole("link", { name: /^Instagram / })).toBeInTheDocument();
      await act(async () => {
        settle(pageWith({ header: { style: "hero", photoUrl: "https://example.com/me.webp" } }));
      });
      expect(headerPhoto()).toHaveClass("lk-hero-photo");
      expect(container.querySelector(".lk-avatar")).toBeNull();
      expect(container.querySelector(".lk-profile-skeleton")).toBeNull();
    });

    it("falls back to the starting header after 2.5 seconds when the read hangs", async () => {
      vi.useFakeTimers();
      getPublicLinksPage.mockReturnValue(new Promise<LinksPage>(() => {}));
      const { container } = open();
      act(() => {
        vi.advanceTimersByTime(2499);
      });
      expect(container.querySelector(".lk-profile-skeleton")).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(container.querySelector(".lk-profile-skeleton")).toBeNull();
      expect(headerPhoto()).toHaveClass("lk-avatar");
      expect(screen.getByText(DEFAULT_LINKS_PAGE.bio)).toBeInTheDocument();
    });
  });

  describe("header styles", () => {
    it("shows the round photo by default, from the site headshot", async () => {
      open();
      await waitFor(() => expect(getPublicLinksPage).toHaveBeenCalled());
      const photo = headerPhoto();
      expect(photo).toHaveClass("lk-avatar");
      expect(photo).toHaveAttribute("src", PERSON.photos.headshot);
      // The h1 under it says her name, so the photo isn't read as well.
      expect(photo).toHaveAttribute("alt", "");
    });

    it("shows the photo hero with her own photo", async () => {
      getPublicLinksPage.mockResolvedValue(
        pageWith({ header: { style: "hero", photoUrl: "https://example.com/me.webp" } }),
      );
      open();
      await waitFor(() => expect(headerPhoto()).toHaveClass("lk-hero-photo"));
      expect(headerPhoto()).toHaveAttribute("src", "https://example.com/me.webp");
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    });

    it("uses the site headshot on the hero when no photo is set", async () => {
      getPublicLinksPage.mockResolvedValue(pageWith({ header: { style: "hero", photoUrl: "" } }));
      open();
      await waitFor(() => expect(headerPhoto()).toHaveClass("lk-hero-photo"));
      expect(headerPhoto()).toHaveAttribute("src", PERSON.photos.headshot);
    });

    it("uses a set photo on the round style too", async () => {
      getPublicLinksPage.mockResolvedValue(
        pageWith({ header: { style: "round", photoUrl: "https://example.com/me.webp" } }),
      );
      open();
      await waitFor(() =>
        expect(headerPhoto()).toHaveAttribute("src", "https://example.com/me.webp"),
      );
      expect(headerPhoto()).toHaveClass("lk-avatar");
    });
  });

  it("puts the theme switch, Subscribe and Share in the top bar", async () => {
    open();
    await waitFor(() => expect(getPublicLinksPage).toHaveBeenCalled());
    const bar = screen.getByRole("banner");
    expect(within(bar).getByRole("button", { name: /switch to dark theme/i })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Share my links" })).toBeInTheDocument();
  });
});
