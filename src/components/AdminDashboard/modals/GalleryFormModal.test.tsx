import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GalleryImage } from "@/types";

vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label, onChange }: { label?: string; onChange: (url: string) => void }) => (
    <button type="button" onClick={() => onChange("https://example.com/new.jpg")}>
      Upload {label}
    </button>
  ),
}));

import { GalleryFormModal } from "./GalleryFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const IMAGE = {
  $id: "g1",
  src: "https://example.com/g1.jpg",
  alt: "Speaking at DevFest",
  caption: "",
  order: 2,
  isPublic: true,
} as GalleryImage;

function renderForm(props: Partial<React.ComponentProps<typeof GalleryFormModal>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSubmit = vi.fn(async () => {});
  const onClose = vi.fn();
  const onDelete = vi.fn(async () => {});
  render(
    <DashContext.Provider value={dash}>
      <ConfirmProvider>
        <GalleryFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          onDelete={onDelete}
          theme="light"
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose, onDelete };
}

describe("GalleryFormModal", () => {
  it("adds a new image last, needing a picture first", async () => {
    const { onSubmit } = renderForm({ totalImages: 5 });
    const drawer = screen.getByRole("dialog", { name: "New image" });
    await userEvent.type(within(drawer).getByLabelText("Alt text"), "  Team offsite ");
    await userEvent.click(within(drawer).getByRole("button", { name: "Add image" }));
    expect(within(drawer).getByRole("alert")).toHaveTextContent("Add an image.");
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.click(within(drawer).getByRole("button", { name: "Upload Image" }));
    await userEvent.click(within(drawer).getByRole("button", { name: "Show on the site" }));
    await userEvent.click(within(drawer).getByRole("button", { name: "Add image" }));
    expect(onSubmit).toHaveBeenCalledWith({
      src: "https://example.com/new.jpg",
      alt: "Team offsite",
      caption: "",
      order: 5,
      isPublic: false,
    });
  });

  it("edits an image and keeps the drawer open when the save fails", async () => {
    const { onSubmit, onClose } = renderForm({
      editingImage: IMAGE,
      onSubmit: vi.fn(async () => Promise.reject(new Error("offline"))),
    });
    const drawer = screen.getByRole("dialog", { name: "Edit image" });
    expect(within(drawer).getByLabelText("Order")).toHaveValue(2);
    await userEvent.type(within(drawer).getByLabelText("Caption"), "Accra");
    await userEvent.click(within(drawer).getByRole("button", { name: "Save changes" }));
    expect(onSubmit).not.toHaveBeenCalled(); // replaced by the rejecting one
    expect(onClose).not.toHaveBeenCalled();
    expect(within(drawer).getByLabelText("Caption")).toHaveValue("Accra");
  });

  it("asks before closing with unsaved changes", async () => {
    const { onClose } = renderForm({ editingImage: IMAGE });
    await userEvent.type(screen.getByLabelText("Caption"), "Accra");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    const ask = await screen.findByRole("alertdialog");
    await userEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("deletes an image after confirming", async () => {
    const { onDelete, onClose, dash } = renderForm({ editingImage: IMAGE });
    await userEvent.click(screen.getByRole("button", { name: /Delete image/ }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent('Delete "Speaking at DevFest"?');
    await userEvent.click(within(ask).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("g1"));
    expect(dash.toast.success).toHaveBeenCalledWith('Deleted "Speaking at DevFest".');
    expect(onClose).toHaveBeenCalled();
  });
});
