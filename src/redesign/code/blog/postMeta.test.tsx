import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CodeBlogPost from "../CodeBlogPost";

const api = vi.hoisted(() => {
  class BlogPostNotFoundError extends Error {}
  return {
    BlogPostNotFoundError,
    getBlogPosts: vi.fn(() => Promise.resolve([])),
    getBlogPostBySlug: vi.fn(),
    addReaction: vi.fn(),
    getPostReactions: vi.fn(() => Promise.resolve({ likes: 0, dislikes: 0 })),
    getVisitorReaction: vi.fn(() => Promise.resolve(null)),
    getPostViewStats: vi.fn(() => Promise.resolve({ readers: 0 })),
    recordBlogView: vi.fn(() => Promise.resolve(null)),
  };
});
vi.mock("@/services/api", () => api);
vi.mock("../../projectsLive", () => ({
  useClientProjects: () => ({ projects: [], settled: true }),
}));

const meta = (key: string) =>
  document.head
    .querySelector(`meta[name="${key}"], meta[property="${key}"]`)
    ?.getAttribute("content");
const canonicals = () => document.head.querySelectorAll('link[rel="canonical"]');

function show(slug: string) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/blog/${slug}`]}>
        <div className="rd code">
          <Routes>
            <Route path="/blog/:slug" element={<CodeBlogPost />} />
          </Routes>
        </div>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

const POST = {
  $id: "p1",
  slug: "the-command-that-saved-me-from-myself-git-reflog",
  title: "The Command That Saved Me From Myself: git reflog",
  excerpt: "There's a specific kind of silence that happens after you run git reset --hard.",
  content: "Body.",
  image: "https://oceaniccodermedia.blob.core.windows.net/media/6a0080d2003470bd36e4/95953.webp",
  publishedAt: "2026-05-10T00:00:00.000Z",
};

beforeEach(() => vi.clearAllMocks());

describe("a blog post's head tags", () => {
  it("names the post, links its own address and shares its cover", async () => {
    api.getBlogPostBySlug.mockResolvedValue(POST);
    show(POST.slug);
    await screen.findByRole("heading", { level: 1, name: POST.title });

    await waitFor(() => expect(canonicals()).toHaveLength(1));
    const url = `https://oceaniccoder.dev/blog/${POST.slug}`;
    expect(canonicals()[0]).toHaveAttribute("href", url);
    // With " · Illona Addae" it would pass 60 characters, so the post title stands alone.
    expect(document.title).toBe(POST.title);
    expect(meta("description")).toBe(POST.excerpt);
    expect(meta("og:url")).toBe(url);
    expect(meta("og:type")).toBe("article");
    expect(meta("og:title")).toBe(POST.title);
    expect(meta("og:image")).toBe(POST.image);
    expect(meta("twitter:image")).toBe(POST.image);
  });

  it("keeps her name on a short title and falls back to the share card without a cover", async () => {
    api.getBlogPostBySlug.mockResolvedValue({
      ...POST,
      slug: "short",
      title: "A short post",
      image: undefined,
    });
    show("short");
    await screen.findByRole("heading", { level: 1, name: "A short post" });

    await waitFor(() => expect(document.title).toBe("A short post · Illona Addae"));
    expect(meta("og:image")).toBe("https://oceaniccoder.dev/og-image.png");
  });
});
