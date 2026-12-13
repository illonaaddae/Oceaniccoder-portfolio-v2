import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Skill } from "@/types";
import { SkillFormModal } from "./SkillFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const SKILL: Skill = {
  $id: "s1",
  name: "TypeScript",
  percentage: 70,
  category: "Frontend Development",
  icon: "SiTypescript",
};

function renderForm(props: Partial<React.ComponentProps<typeof SkillFormModal>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSubmit = vi.fn(async () => {});
  const onClose = vi.fn();
  render(
    <DashContext.Provider value={dash}>
      <ConfirmProvider>
        <SkillFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          theme="light"
          editingSkill={SKILL}
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose };
}

describe("SkillFormModal", () => {
  it("fills the form and saves the level", async () => {
    const { onSubmit } = renderForm();
    expect(screen.getByLabelText("Name")).toHaveValue("TypeScript");
    const level = screen.getByRole("slider", { name: /Level/ });
    expect(level).toHaveValue("70");
    expect(level).toHaveAttribute("aria-valuetext", "70%");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "TypeScript",
        percentage: 70,
        category: "Frontend Development",
        icon: "SiTypescript",
      }),
    );
  });

  it("asks for a group before saving a new skill", async () => {
    const { onSubmit } = renderForm({ editingSkill: null });
    await userEvent.type(screen.getByLabelText("Name"), "Go");
    await userEvent.click(screen.getByRole("button", { name: "Add skill" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a group");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: /^Group/ })).toHaveFocus();
  });

  it("keeps the drawer open when the save fails", async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error("offline");
    });
    const { onClose } = renderForm({ onSubmit });
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks before deleting, then deletes and says so", async () => {
    const onDelete = vi.fn(async () => {});
    const { dash, onClose } = renderForm({ onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete skill" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "TypeScript"?' });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete skill" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("s1"));
    expect(dash.toast.success).toHaveBeenCalledWith('Deleted "TypeScript".');
    expect(onClose).toHaveBeenCalled();
  });
});
