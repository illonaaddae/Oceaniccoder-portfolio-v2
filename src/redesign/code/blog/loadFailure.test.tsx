import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CodeBlog from "../CodeBlog";
import CodeBlogPost from "../CodeBlogPost";
import { SAVED_POSTS } from "./savedPosts";

const api = vi.hoisted(() => {
  class BlogPostNotFoundError extends Error {}
  return {
    BlogPostNotFoundError,
    getBlogPosts: vi.fn(),
    getBlogPostBySlug: vi.fn(),
    addReaction: vi.fn(),
    getPostReactions: vi.fn(() => Promise.resolve({ likes: 0, dislikes: 0 })),
    getVisitorReaction: vi.fn(() => Promise.resolve(null)),
    getPostViewStats: vi.fn(() => Promise.resolve({ readers: 0 })),
    recordBlogView: vi.fn(() => Promise.resolve(null)),
  };
});
vi.mock("@/services/api", () => api);
vi.mock("../projectsLive", () => ({
  useClientProjects: () => ({ projects: [], settled: true }),
}));

/* What the local server and a dropped connection both look like to the page. */
const offline = () => Promise.reject(new SyntaxError("Unexpected token '<'"));

function show(path: string) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <div className="rd code">
          <Routes>
            <Route path="/new/code/blog" element={<CodeBlog />} />
            <Route path="/new/code/blog/:slug" element={<CodeBlogPost />} />
          </Routes>
        </div>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getBlogPosts.mockImplementation(offline);
  api.getBlogPostBySlug.mockImplementation(offline);
});

describe("blog list when the posts can't be loaded", () => {
  it("falls back to the saved posts home shows, and says the list is incomplete", async () => {
    show("/new/code/blog");

    expect(
      await screen.findByText("The full list couldn’t be loaded. Showing the 3 newest posts."),
    ).toBeInTheDocument();
    for (const post of SAVED_POSTS) {
      expect(
        screen.getByRole("link", { name: new RegExp(post.title.slice(0, 20)) }),
      ).toHaveAttribute("href", `/new/code/blog/${post.slug}`);
    }
  });

  it("still lists the live posts when they load", async () => {
    api.getBlogPosts.mockResolvedValue([
      { $id: "a", slug: "live-post", title: "A live post", excerpt: "", content: "" },
    ]);
    show("/new/code/blog");

    expect(await screen.findByRole("link", { name: /A live post/ })).toBeInTheDocument();
    expect(screen.queryByText(/couldn’t be loaded/)).not.toBeInTheDocument();
  });
});

describe("blog post when it can't be loaded", () => {
  it("shows a saved post's title and summary, not the not-found page", async () => {
    const saved = SAVED_POSTS[0];
    show(`/new/code/blog/${saved.slug}`);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(saved.title);
    expect(screen.getByText(saved.excerpt)).toBeInTheDocument();
    expect(
      screen.getByText("The full article couldn’t be loaded. Please try again later."),
    ).toBeInTheDocument();
    expect(screen.queryByText("That post isn’t here.")).not.toBeInTheDocument();
    // No reactions or comments for a post that didn't load.
    expect(screen.queryByRole("button", { name: /Helpful/ })).not.toBeInTheDocument();
    expect(api.recordBlogView).not.toHaveBeenCalled();
  });

  it("says the article couldn't be loaded when it isn't one of the saved posts", async () => {
    show("/new/code/blog/getting-started-react");

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "This article couldn’t be loaded.",
    );
    expect(screen.getByText("Please try again later.")).toBeInTheDocument();
    expect(screen.queryByText("That post isn’t here.")).not.toBeInTheDocument();
  });

  it("keeps the not-found page for a slug the API says doesn't exist", async () => {
    api.getBlogPostBySlug.mockRejectedValue(new api.BlogPostNotFoundError("Blog post not found"));
    show("/new/code/blog/no-such-post");

    expect(await screen.findByText("That post isn’t here.")).toBeInTheDocument();
  });

  it("keeps the not-found page for an unpublished post", async () => {
    api.getBlogPostBySlug.mockResolvedValue({
      $id: "d",
      slug: "draft",
      title: "Draft",
      excerpt: "",
      content: "",
      published: false,
    });
    show("/new/code/blog/draft");

    expect(await screen.findByText("That post isn’t here.")).toBeInTheDocument();
  });
});
