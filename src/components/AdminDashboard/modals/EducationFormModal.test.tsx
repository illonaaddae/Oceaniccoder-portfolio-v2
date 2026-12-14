import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Education } from "@/types";

vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => <div data-testid="image-upload">{label}</div>,
}));

import { EducationFormModal } from "./EducationFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const IU: Education = {
  $id: "iu",
  institution: "IU International University of Applied Sciences",
  degree: "Bachelor of Science",
  field: "B.Sc. Applied Artificial Intelligence - 180 ECTS - en",
  period: "May 2026 – Present",
  classHonours: "In Progress",
  gpa: "N/A",
  startDate: "2026-05-01",
  isOngoing: true,
  isVisible: true,
  location: "Erfurt, Germany (Online)",
  description:
    "Specializing in Applied Artificial Intelligence, focusing on Machine Learning, Deep Learning, NLP, and Computer Vision.",
};

function renderForm(props: Partial<React.ComponentProps<typeof EducationFormModal>> = {}) {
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
        <EducationFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          onDelete={onDelete}
          theme="light"
          editingEducation={IU}
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose, onDelete };
}

describe("EducationFormModal", () => {
  it("shows the programme as the About page will, focus areas and all", () => {
    renderForm();
    const preview = screen.getByRole("group", { name: "On the About page" });
    expect(preview).toHaveTextContent("May 2026 – Present · In progress");
    expect(preview).toHaveTextContent("Bachelor of Science in Applied Artificial Intelligence");
    expect(preview).toHaveTextContent("180 ECTS");
    const focus = within(preview).getByRole("list", { name: "Focus areas" });
    expect(within(focus).getAllByRole("listitem")).toHaveLength(4);
  });

  it("saves the programme, finishing it when she unticks Still studying", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Still studying here" }));
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          institution: "IU International University of Applied Sciences",
          isOngoing: false,
          period: "May 2026",
          isVisible: true,
        }),
      ),
    );
  });

  it("hides a programme from the About page", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Hidden" }));
    expect(screen.getByRole("group", { name: "Hidden from the About page" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ isVisible: false })),
    );
  });

  it("asks for a start year before adding a programme", async () => {
    const { onSubmit } = renderForm({ editingEducation: null });
    await userEvent.type(screen.getByRole("textbox", { name: "Degree" }), "MSc");
    await userEvent.click(screen.getByRole("button", { name: "School" }));
    await userEvent.type(screen.getByRole("textbox", { name: "School" }), "Somewhere");
    await userEvent.click(screen.getByRole("button", { name: /Add programme/ }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose the year you started");
  });

  it("asks before deleting, then deletes and says so", async () => {
    const { onDelete, dash } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: /Delete programme/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete programme" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("iu"));
    expect(dash.toast.success).toHaveBeenCalledWith(
      'Deleted "Bachelor of Science in Applied Artificial Intelligence".',
    );
  });
});
