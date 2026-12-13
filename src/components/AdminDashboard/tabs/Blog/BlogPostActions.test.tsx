import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { BlogPost } from "@/types";
import { BlogPostActions } from "./BlogPostActions";

const post = (fields: Partial<BlogPost> = {}): BlogPost => ({
  $id: "doc123",
  title: "A post",
  slug: "a-post",
  excerpt: "",
  content: "",
  ...fields,
});

const show = (p: BlogPost) =>
  render(<BlogPostActions post={p} theme="light" isReadOnly onEdit={vi.fn()} onDelete={vi.fn()} />);

describe("BlogPostActions", () => {
  it("opens the post on the site by its slug", () => {
    show(post());
    expect(screen.getByTitle("View")).toHaveAttribute("href", "/blog/a-post");
  });

  // The site's post page reads slugs only; a document id would land on its 404.
  it("offers no View link for a post without a slug", () => {
    show(post({ slug: "" }));
    expect(screen.queryByTitle("View")).toBeNull();
  });
});
