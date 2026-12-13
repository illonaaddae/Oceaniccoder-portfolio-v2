import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlogPost } from "@/types";
import CodeBlog from "../CodeBlog";

const api = vi.hoisted(() => ({ getBlogPosts: vi.fn() }));
vi.mock("@/services/api", () => api);

/** 25 posts, newest first: the lead, then 24 archive rows (pages of 10, 10, 4). */
const POSTS: BlogPost[] = Array.from({ length: 25 }, (_, i) => ({
  $id: `p${i}`,
  slug: `post-${i}`,
  title: `Post number ${i}`,
  excerpt: "",
  content: "",
  category: i % 2 ? "Odd" : "Even",
  publishedAt: new Date(Date.UTC(2026, 11, 25 - i)).toISOString(),
}));

let where = "";
let navigate: (to: number) => void = () => {};
function Spy() {
  const location = useLocation();
  where = location.search;
  navigate = useNavigate() as unknown as (to: number) => void;
  return null;
}

function show(path = "/blog") {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <div className="rd code">
          <Routes>
            <Route
              path="/blog"
              element={
                <>
                  <CodeBlog />
                  <Spy />
                </>
              }
            />
          </Routes>
        </div>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

const rows = () =>
  [...document.querySelectorAll(".bl-row-link .bl-row-title")].map((n) => n.textContent);
const titles = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `Post number ${from + i}`);

beforeEach(() => {
  api.getBlogPosts.mockResolvedValue(POSTS);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe("Writing index pages", () => {
  it("shows the lead and ten rows on page 1, with no page in the address", async () => {
    show();
    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("Latest")).toBeInTheDocument();
    expect(rows()).toEqual(titles(1, 10));
    expect(where).toBe("");
    expect(screen.getByRole("navigation", { name: "Writing pages" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
  });

  it("moves to page 2 in the address, drops the lead, and focuses the first new row", async () => {
    const user = userEvent; // v13: no setup()
    show();
    await screen.findByText("Page 1 of 3");

    await user.click(screen.getByRole("button", { name: /Next/ }));

    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(where).toBe("?page=2");
    expect(screen.queryByText("Latest")).not.toBeInTheDocument();
    expect(rows()).toEqual(titles(11, 20));
    expect(screen.getByRole("link", { name: /Post number 11/ })).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("goes back to page 1 with the browser's Back", async () => {
    const user = userEvent; // v13: no setup()
    show();
    await screen.findByText("Page 1 of 3");
    await user.click(screen.getByRole("button", { name: /Next/ }));
    expect(where).toBe("?page=2");

    act(() => navigate(-1));

    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    expect(where).toBe("");
    expect(screen.getByText("Latest")).toBeInTheDocument();
  });

  it("opens a shared page link on that page", async () => {
    show("/blog?page=3");
    expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
    expect(rows()).toEqual(titles(21, 24));
    expect(screen.getByRole("button", { name: /Next/ })).toBeDisabled();
  });

  it("shows the last page for a page past the end, and corrects the address", async () => {
    show("/blog?page=99");
    expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
    expect(rows()).toEqual(titles(21, 24));
    await waitFor(() => expect(where).toBe("?page=3"));
  });

  it("treats a page that isn't a number as page 1", async () => {
    show("/blog?page=abc");
    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    await waitFor(() => expect(where).toBe(""));
  });

  it("starts a topic from page 1", async () => {
    const user = userEvent; // v13: no setup()
    show("/blog?page=2");
    await screen.findByText("Page 2 of 3");

    await user.click(screen.getByRole("button", { name: /^Odd/ }));

    expect(where).toBe("?topic=Odd");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(rows()[0]).toBe("Post number 1");
  });

  it("starts a search from page 1", async () => {
    const user = userEvent; // v13: no setup()
    show("/blog?page=2");
    await screen.findByText("Page 2 of 3");

    await user.type(screen.getByRole("searchbox", { name: "Search writing" }), "number 2");

    await waitFor(() => expect(where).toBe("?q=number+2"));
    // "number 2" matches Post number 2 and 20 to 24: one page, no pager.
    expect(rows()).toEqual(["Post number 2", ...titles(20, 24)]);
    expect(screen.queryByRole("navigation", { name: "Writing pages" })).not.toBeInTheDocument();
  });

  it("keeps a searched page from a shared link", async () => {
    show("/blog?q=post&page=2");
    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
    // Searching has no lead: page 2 starts at the 11th match.
    expect(rows()[0]).toBe("Post number 10");
    expect(where).toBe("?q=post&page=2");
  });
});
