import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BlogPost, Comment } from "@/types";

const C: Comment[] = [
  {
    $id: "c1",
    postId: "p1",
    authorName: "Ama Owusu",
    authorEmail: "ama@example.com",
    content: "This helped me ship my first API.",
    $createdAt: "2026-12-10T10:00:00Z",
  },
  {
    $id: "c2",
    postId: "p1",
    authorName: "Kofi Boateng",
    content: "Same here, thanks!",
    parentId: "c1",
    $createdAt: "2026-12-11T10:00:00Z",
  },
  {
    $id: "c3",
    postId: "p2",
    authorName: "Spam Bot",
    content: "Buy followers now",
    isApproved: false,
    $createdAt: "2026-12-12T10:00:00Z",
  },
];
const P = [
  {
    $id: "p1",
    title: "From static frontend to full stack",
    slug: "from-static-frontend-to-full-stack",
  },
  { $id: "p2", title: "A draft without a slug" },
] as BlogPost[];

const updateComment = vi.fn();
const deleteComment = vi.fn();
const getAllComments = vi.fn();
vi.mock("@/services/api", () => ({
  getAllComments: () => getAllComments(),
  getBlogPosts: async () => P,
  updateComment: (id: string, d: unknown) => updateComment(id, d),
  deleteComment: (id: string) => deleteComment(id),
}));

import { CommentsTab } from "./CommentsTab";

const rows = () =>
  within(screen.getByRole("list", { name: "Comments" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.firstChild?.textContent);

beforeEach(() => {
  // The API sends newest first.
  getAllComments.mockReset().mockResolvedValue([...C].reverse());
  updateComment.mockReset().mockResolvedValue({});
  deleteComment.mockReset().mockResolvedValue(undefined);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("CommentsTab", () => {
  it("lists comments newest first with their post, and counts plainly", async () => {
    render(<CommentsTab theme="light" />);
    await screen.findByRole("list", { name: "Comments" });
    expect(rows()).toEqual(["Spam Bot", "Kofi Boateng", "Ama Owusu"]);
    expect(screen.getByText("2 on the site, 1 hidden")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Ama Owusu, on\s*From static/ }),
    ).toBeInTheDocument();
  });

  it("filters hidden ones and replies, and searches by post title", async () => {
    render(<CommentsTab theme="light" />);
    await screen.findByRole("list", { name: "Comments" });
    await userEvent.click(screen.getByRole("button", { name: /^Hidden/ }));
    expect(rows()).toEqual(["Spam Bot"]);
    await userEvent.click(screen.getByRole("button", { name: /^Replies/ }));
    expect(rows()).toEqual(["Kofi Boateng"]);
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search comments" }), "draft");
    expect(rows()).toEqual(["Spam Bot"]);
  });

  it("shows what a reply answers and hides it from the site", async () => {
    render(<CommentsTab theme="light" />);
    await userEvent.click(await screen.findByRole("button", { name: /^Kofi Boateng/ }));
    const drawer = await screen.findByRole("dialog", { name: "Kofi Boateng" });
    expect(within(drawer).getByText("This helped me ship my first API.")).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: /Open the post/ })).toHaveAttribute(
      "href",
      "/blog/from-static-frontend-to-full-stack",
    );
    await userEvent.click(within(drawer).getByRole("button", { name: "Hide from the site" }));
    await waitFor(() => expect(updateComment).toHaveBeenCalledWith("c2", { isApproved: false }));
    expect(
      await within(drawer).findByRole("button", { name: "Show on the site" }),
    ).toBeInTheDocument();
  });

  it("deletes after asking, and closes the drawer", async () => {
    render(<CommentsTab theme="light" />);
    await userEvent.click(await screen.findByRole("button", { name: /^Spam Bot/ }));
    const drawer = await screen.findByRole("dialog", { name: "Spam Bot" });
    expect(within(drawer).queryByRole("link", { name: /Open the post/ })).toBeNull();
    await userEvent.click(within(drawer).getByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(deleteComment).toHaveBeenCalledWith("c3"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rows()).toEqual(["Kofi Boateng", "Ama Owusu"]);
  });

  it("keeps the comment as it was when hiding fails", async () => {
    updateComment.mockRejectedValue(new Error("403"));
    render(<CommentsTab theme="light" />);
    await userEvent.click(await screen.findByRole("button", { name: /^Ama Owusu/ }));
    const drawer = await screen.findByRole("dialog", { name: "Ama Owusu" });
    await userEvent.click(within(drawer).getByRole("button", { name: "Hide from the site" }));
    await waitFor(() => expect(updateComment).toHaveBeenCalled());
    expect(within(drawer).getByRole("button", { name: "Hide from the site" })).toBeInTheDocument();
  });

  it("says so when comments can't load", async () => {
    getAllComments.mockRejectedValue(new Error("offline"));
    render(<CommentsTab theme="light" />);
    expect(await screen.findByText(/Couldn't load comments/)).toBeInTheDocument();
  });

  it("shows no names, words or search on the read-only dashboard", async () => {
    render(<CommentsTab theme="light" isReadOnly />);
    await screen.findByRole("list", { name: "Comments" });
    expect(screen.queryByText("Ama Owusu")).toBeNull();
    expect(screen.queryByText(/ship my first API/)).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByText("Private comment")).toHaveLength(3);
  });
});
