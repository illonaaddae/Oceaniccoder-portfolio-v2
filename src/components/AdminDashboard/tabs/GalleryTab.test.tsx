import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GalleryImage } from "@/types";
import { GalleryTab } from "./GalleryTab";
import { DashContext, type DashActions } from "../shell/DashContext";

const img = (id: string, alt: string, order: number, extra: Partial<GalleryImage> = {}) =>
  ({ $id: id, src: `https://example.com/${id}.jpg`, alt, order, ...extra }) as GalleryImage;

const GALLERY = [
  img("b", "Team offsite", 1, { caption: "Accra, 2025" }),
  img("a", "Speaking at DevFest", 0),
  img("c", "Hackathon", 2, { isPublic: false }),
];

function renderTab(props: Partial<React.ComponentProps<typeof GalleryTab>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onUpdateOrder = vi.fn(async () => {});
  const onToggleVisibility = vi.fn(async () => {});
  const onEdit = vi.fn();
  render(
    <DashContext.Provider value={dash}>
      <GalleryTab
        theme="light"
        loading={false}
        gallery={GALLERY}
        onUpdateOrder={onUpdateOrder}
        onToggleVisibility={onToggleVisibility}
        onEdit={onEdit}
        onShowForm={vi.fn()}
        {...props}
      />
    </DashContext.Provider>,
  );
  return { dash, onUpdateOrder, onToggleVisibility, onEdit };
}

const titles = () =>
  within(screen.getByRole("list", { name: /Gallery images/ }))
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);

describe("GalleryTab", () => {
  it("lists images in site order with a count, captions and hidden ones marked", () => {
    renderTab();
    expect(screen.getByText("3 images, 1 hidden")).toBeInTheDocument();
    expect(titles()).toEqual(["Speaking at DevFest", "Team offsite", "Hackathon"]);
    expect(screen.getByText("Accra, 2025")).toBeInTheDocument();
    expect(screen.getAllByText("On the site")).toHaveLength(2);
    expect(screen.getAllByText("Hidden")).toHaveLength(1);
  });

  it("opens an image's drawer from its title", async () => {
    const { onEdit } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Team offsite" }));
    expect(onEdit).toHaveBeenCalledWith(GALLERY[0]);
  });

  it("moves an image by renumbering the whole list", async () => {
    const { onUpdateOrder, dash } = renderTab({
      // Two images sharing an order still swap.
      gallery: [img("a", "First", 0), img("b", "Second", 0), img("c", "Third", 0)],
    });
    expect(screen.getByRole("button", { name: "Move First earlier" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Move First later" }));
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Moved First to position 2"),
    );
    // Second already holds 0; the others take 1 and 2.
    expect(onUpdateOrder.mock.calls).toEqual([
      ["a", 1],
      ["c", 2],
    ]);
  });

  it("hides and shows an image", async () => {
    const { onToggleVisibility, dash } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Hide Team offsite" }));
    expect(onToggleVisibility).toHaveBeenCalledWith("b", false);
    // One change at a time: the next waits for this one.
    await waitFor(() => expect(dash.toast.success).toHaveBeenCalledWith("Team offsite is hidden"));
    await userEvent.click(screen.getByRole("button", { name: "Show Hackathon" }));
    expect(onToggleVisibility).toHaveBeenCalledWith("c", true);
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Hackathon is on the site"),
    );
  });

  it("says when a change fails", async () => {
    const { dash } = renderTab({
      onToggleVisibility: vi.fn(async () => Promise.reject(new Error("x"))),
    });
    await userEvent.click(screen.getByRole("button", { name: "Hide Team offsite" }));
    await waitFor(() =>
      expect(dash.toast.error).toHaveBeenCalledWith("Couldn't change that. Try again."),
    );
  });

  it("shows only the pictures and titles on the read-only dashboard", () => {
    renderTab({ isReadOnly: true });
    expect(titles()).toHaveLength(3);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("Hidden")).toBeNull();
  });

  it("offers the first image when there are none", () => {
    renderTab({ gallery: [] });
    expect(screen.getByText("No images yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add your first image" })).toBeInTheDocument();
  });
});
