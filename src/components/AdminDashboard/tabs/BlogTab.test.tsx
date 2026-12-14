import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BlogPost } from "@/types";

const getAllBlogViewStats = vi.fn();
vi.mock("@/services/api/blogViews", () => ({
  fetchAllBlogViewStats: () => getAllBlogViewStats(),
}));
vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => <div data-testid="image-upload">{label}</div>,
}));

import BlogTab from "./BlogTab";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const post = (over: Partial<BlogPost>): BlogPost => ({
  $id: "p1",
  title: "Shipping a portfolio",
  slug: "shipping-a-portfolio",
  excerpt: "How the site went live.",
  content: "Body text here.",
  category: "Career",
  tags: ["react"],
  publishedAt: "2026-11-02",
  readTime: "3 min read",
  image: "",
  featured: false,
  published: true,
  ...over,
});

const POSTS = [
  post({ $id: "p1", featured: true }),
  post({
    $id: "p2",
    title: "Draft about Azure",
    slug: "draft-about-azure",
    category: "Cloud & DevOps",
    tags: ["azure"],
    published: false,
    publishedAt: "2026-12-01",
  }),
  post({
    $id: "p3",
    title: "Fellowships worth applying to",
    slug: "fellowships",
    category: "Opportunities",
    tags: ["funding"],
    publishedAt: "2026-10-10",
  }),
];

let dash: DashActions;
const onAdd = vi.fn();
const onEdit = vi.fn();
const onDelete = vi.fn();

function renderTab(props: Partial<React.ComponentProps<typeof BlogTab>> = {}) {
  dash = { toast: { success: vi.fn(), error: vi.fn() }, refreshWaiting: vi.fn() };
  return render(
    <DashContext.Provider value={dash}>
      <ConfirmProvider>
        <BlogTab
          blogPosts={POSTS}
          onAdd={onAdd}
          onEdit={onEdit}
          onDelete={onDelete}
          theme="light"
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
}

const rows = () => within(screen.getByRole("list", { name: "Posts" })).getAllByRole("listitem");
const kpi = (name: string) => screen.getByRole("group", { name });

beforeEach(() => {
  getAllBlogViewStats.mockReset().mockResolvedValue({
    p1: { readers: 16, reads: 19 },
    p3: { readers: 4, reads: 4 },
  });
  onAdd.mockReset().mockResolvedValue(undefined);
  onEdit.mockReset().mockResolvedValue(undefined);
  onDelete.mockReset().mockResolvedValue(undefined);
});

describe("BlogTab list", () => {
  it("counts posts as bare numbers and readers once they load", async () => {
    renderTab();
    expect(within(kpi("Published")).getByText("2")).toBeInTheDocument();
    expect(within(kpi("Drafts")).getByText("1")).toBeInTheDocument();
    expect(within(kpi("Featured")).getByText("1")).toBeInTheDocument();
    expect(within(kpi("Readers")).getByText("—")).toBeInTheDocument();
    expect(await within(kpi("Readers")).findByText("20")).toBeInTheDocument();
  });

  it("says readers couldn't load instead of showing zero", async () => {
    getAllBlogViewStats.mockReset().mockRejectedValue(new Error("down"));
    renderTab();
    expect(await within(kpi("Readers")).findByText("Couldn't load readers")).toBeInTheDocument();
    expect(within(kpi("Readers")).getByText("—")).toBeInTheDocument();
  });

  it("shows each post's status, featured mark and readers", async () => {
    renderTab();
    await within(kpi("Readers")).findByText("20");
    const first = rows().find((r) => r.textContent?.includes("Shipping a portfolio"))!;
    expect(first).toHaveTextContent("Published");
    expect(first).toHaveTextContent(", featured");
    expect(first).toHaveTextContent("16");
    const draft = rows().find((r) => r.textContent?.includes("Draft about Azure"))!;
    expect(draft).toHaveTextContent("Draft");
  });

  it("filters to drafts and searches by tag", async () => {
    const user = userEvent;
    renderTab();
    await user.click(screen.getByRole("button", { name: /^Drafts/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Draft about Azure");

    await user.click(screen.getByRole("button", { name: /^All/ }));
    await user.type(screen.getByRole("searchbox", { name: "Search posts" }), "funding");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Fellowships worth applying to");
  });

  it("opens posts on the site from the read-only dashboard, with no editing", () => {
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: "New post" })).toBeNull();
    const link = within(rows()[0]).getByRole("link");
    expect(link).toHaveAttribute("href", "/blog/shipping-a-portfolio");
    expect(link).toHaveAttribute("target", "_blank");
  });
});

describe("BlogTab post drawer", () => {
  it("edits a post in a side drawer and saves it", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    const drawer = screen.getByRole("dialog", { name: "Edit post" });
    const title = within(drawer).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Shipping it");
    await user.click(within(drawer).getByRole("button", { name: "Save changes" }));
    expect(onEdit).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ title: "Shipping it", slug: "shipping-a-portfolio" }),
    );
    await waitFor(() => expect(dash.toast.success).toHaveBeenCalledWith('Saved "Shipping it".'));
    expect(screen.queryByRole("dialog", { name: "Edit post" })).toBeNull();
  });

  it("links a published post to its page on the site", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    expect(
      within(screen.getByRole("dialog", { name: "Edit post" })).getByRole("link", {
        name: /View on site/,
      }),
    ).toHaveAttribute("href", "/blog/shipping-a-portfolio");
  });

  it("asks before closing over unsaved changes, and keeps them on Keep editing", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    const drawer = screen.getByRole("dialog", { name: "Edit post" });
    await user.type(within(drawer).getByLabelText("Excerpt"), " More.");
    await user.click(within(drawer).getByRole("button", { name: "Close" }));
    await user.click(await screen.findByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("dialog", { name: "Edit post" })).toBeInTheDocument();
    expect(within(drawer).getByLabelText("Excerpt")).toHaveValue("How the site went live. More.");
  });

  it("closes without asking when nothing changed", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    await user.click(
      within(screen.getByRole("dialog", { name: "Edit post" })).getByRole("button", {
        name: "Close",
      }),
    );
    expect(screen.queryByRole("dialog", { name: "Edit post" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Keep editing" })).toBeNull();
  });

  it("saves a post as a draft with the Draft pill", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    const drawer = screen.getByRole("dialog", { name: "Edit post" });
    // Status is under Publishing, the drawer's third part.
    await user.click(within(drawer).getByRole("button", { name: "Publishing" }));
    await user.click(within(drawer).getByRole("button", { name: "Draft" }));
    expect(within(drawer).getByRole("button", { name: "Draft" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(drawer).getByRole("button", { name: "Save changes" }));
    expect(onEdit).toHaveBeenCalledWith("p1", expect.objectContaining({ published: false }));
  });

  it("deletes a post after confirming and closes the drawer", async () => {
    const user = userEvent;
    renderTab();
    await user.click(within(rows()[0]).getByRole("button"));
    await user.click(
      within(screen.getByRole("dialog", { name: "Edit post" })).getByRole("button", {
        name: "Delete post",
      }),
    );
    // The confirm's own button carries the same words; it is the last one.
    const buttons = await screen.findAllByRole("button", { name: "Delete post" });
    await user.click(buttons[buttons.length - 1]);
    expect(onDelete).toHaveBeenCalledWith("p1");
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith('Deleted "Shipping a portfolio".'),
    );
    expect(screen.queryByRole("dialog", { name: "Edit post" })).toBeNull();
  });

  it("offers Opportunities as a category", async () => {
    const user = userEvent;
    renderTab();
    await user.click(screen.getByRole("button", { name: "New post" }));
    const drawer = screen.getByRole("dialog", { name: "New post" });
    await user.click(within(drawer).getByRole("combobox", { name: /Category/ }));
    expect(screen.getByRole("option", { name: "Opportunities" })).toBeInTheDocument();
  });

  it("won't save an empty post from Preview: it goes back to Write and says why", async () => {
    const user = userEvent;
    renderTab();
    await user.click(screen.getByRole("button", { name: "New post" }));
    const drawer = screen.getByRole("dialog", { name: "New post" });
    await user.type(within(drawer).getByLabelText("Title"), "Empty");
    await user.type(within(drawer).getByLabelText("Excerpt"), "Nothing yet");
    await user.click(within(drawer).getByRole("button", { name: "Content" }));
    await user.click(within(drawer).getByRole("button", { name: /Preview/ }));
    // Saving from another part still finds the empty body and goes back to it.
    await user.click(within(drawer).getByRole("button", { name: "Publishing" }));
    await user.click(within(drawer).getByRole("button", { name: "Create post" }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(within(drawer).getByText("Write the post before saving it.")).toBeInTheDocument();
    expect(within(drawer).getByRole("textbox", { name: /Markdown/ })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(within(drawer).getByRole("button", { name: "Content" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("opens on Details, with the cover first", async () => {
    renderTab();
    await userEvent.click(within(rows()[0]).getByRole("button"));
    const drawer = screen.getByRole("dialog", { name: "Edit post" });
    expect(within(drawer).getByRole("button", { name: "Details" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const details = within(drawer).getByRole("region", { name: "Details" });
    const cover = within(details).getByTestId("image-upload");
    const title = within(details).getByLabelText("Title");
    expect(
      cover.compareDocumentPosition(title) & window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
