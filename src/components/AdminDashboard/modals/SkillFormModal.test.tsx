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
  it("fills the form, shows no level, and saves the stored number untouched", async () => {
    const { onSubmit } = renderForm();
    expect(screen.getByLabelText("Name")).toHaveValue("TypeScript");
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "On the site" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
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

  it("hides a skill from the About page, and shows it again", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Hidden" }));
    expect(screen.getByRole("button", { name: "Hidden" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ percentage: 0 })),
    );
  });

  it("brings a hidden skill back at the show level", async () => {
    const { onSubmit } = renderForm({ editingSkill: { ...SKILL, percentage: 10 } });
    expect(screen.getByRole("button", { name: "Hidden" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "On the site" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ percentage: 80 })),
    );
  });

  it("says when a project keeps a hidden skill on the site", async () => {
    renderForm({ editingSkill: { ...SKILL, name: "Next.js", percentage: 10 } });
    expect(
      screen.getByText(/It still shows: .*West Africa Wander.* is built with it\./),
    ).toBeInTheDocument();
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
