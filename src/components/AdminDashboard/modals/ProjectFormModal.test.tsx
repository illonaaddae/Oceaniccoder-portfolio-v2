import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project } from "@/types";

vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => <div data-testid="image-upload">{label}</div>,
}));

import { ProjectFormModal } from "./ProjectFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const PROJECT: Project = {
  $id: "p1",
  title: "Wander",
  description: "Bookings for a travel company",
  category: "Web App",
  technologies: ["Next.js"],
  status: "In Progress",
  year: "2026",
  solution: "A long story.",
};

function renderForm(props: Partial<React.ComponentProps<typeof ProjectFormModal>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSubmit = vi.fn(async () => {});
  const onClose = vi.fn();
  render(
    <DashContext.Provider value={dash}>
      <ConfirmProvider>
        <ProjectFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          theme="light"
          editingProject={PROJECT}
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose };
}

describe("ProjectFormModal", () => {
  it("shows one part of the form at a time, Basics first", async () => {
    renderForm();
    expect(screen.getByLabelText("Title")).toBeVisible();
    expect(screen.queryByLabelText("The solution")).not.toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Case study" }));
    expect(screen.getByLabelText("The solution")).toHaveValue("A long story.");
    expect(screen.getByLabelText("Title")).not.toBeVisible();
  });

  it("saves every part, not just the one showing", async () => {
    const { onSubmit, onClose } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Case study" }));
    await userEvent.type(screen.getByLabelText("Results"), "Live with testers");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const saved = (onSubmit.mock.calls[0] as unknown[])[0] as Project;
    expect(saved).toMatchObject({ title: "Wander", results: "Live with testers" });
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the drawer open with the edits when the save fails", async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error("network down");
    });
    const { onClose } = renderForm({ onSubmit });
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Edit project" })).toBeInTheDocument();
  });

  it("asks before closing over unsaved edits", async () => {
    const { onClose } = renderForm();
    await userEvent.type(screen.getByLabelText("Title"), " Ghana");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    const confirm = await screen.findByRole("alertdialog");
    await userEvent.click(within(confirm).getByRole("button", { name: /keep/i }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes at once when nothing changed", async () => {
    const { onClose } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("chooses type and status with pills", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Client project" }));
    await userEvent.click(screen.getByRole("button", { name: "Completed" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0] as unknown[])[0]).toMatchObject({
      kind: "client",
      status: "Completed",
    });
  });

  it("deletes from the drawer and says so", async () => {
    const onDelete = vi.fn(async () => {});
    const { dash, onClose } = renderForm({ onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("p1"));
    expect(dash.toast.success).toHaveBeenCalledWith('Deleted "Wander".');
    expect(onClose).toHaveBeenCalled();
  });
});
