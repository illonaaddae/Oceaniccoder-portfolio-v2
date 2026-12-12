import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CommentCard } from "./CommentCard";

const show = (slug: string | null) =>
  render(
    <MemoryRouter>
      <CommentCard
        comment={{ $id: "c1", postId: "doc123", authorName: "Ama", content: "Nice post" }}
        theme="light"
        isReadOnly={false}
        cardStyles=""
        textPrimary=""
        textSecondary=""
        textMuted=""
        deleteConfirm={null}
        setDeleteConfirm={vi.fn()}
        getPostTitle={() => "A post"}
        getPostSlug={() => slug}
        formatDate={() => ""}
        onToggleApproval={vi.fn()}
        onDelete={vi.fn()}
      />
    </MemoryRouter>,
  );

describe("CommentCard", () => {
  it("links to the post on the site by its slug", () => {
    show("a-post");
    expect(screen.getByRole("link", { name: "A post" })).toHaveAttribute("href", "/blog/a-post");
  });

  // The site's post page reads slugs only; a document id would land on its 404.
  it("names a post without a slug, without a link", () => {
    show(null);
    expect(screen.getByText("A post")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "A post" })).toBeNull();
  });
});
