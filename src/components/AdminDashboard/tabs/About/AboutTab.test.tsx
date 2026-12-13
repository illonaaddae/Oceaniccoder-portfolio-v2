import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { About } from "@/types";
import { AboutTab } from "./index";
import { DashContext, type DashActions } from "../../shell/DashContext";

vi.mock("../../ImageUpload", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <label>
      CV file
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  ),
}));

const ABOUT: About = {
  $id: "a1",
  title: "Old title",
  story: "Old story",
  yearsExperience: 3,
  studentsMentored: 20,
  techTalks: 2,
  resumeUrl: "/cv",
};

function renderTab(props: Partial<React.ComponentProps<typeof AboutTab>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSave = vi.fn(async () => {});
  render(
    <DashContext.Provider value={dash}>
      <AboutTab theme="light" loading={false} about={ABOUT} onSave={onSave} {...props} />
    </DashContext.Provider>,
  );
  return { dash, onSave };
}

const save = () => screen.getByRole("button", { name: /Save changes/ });

describe("AboutTab", () => {
  it("shows only what the new site reads, as its facts read", () => {
    renderTab();
    expect(screen.getByLabelText("Years building")).toHaveValue("3");
    expect(screen.getByLabelText("Students mentored")).toHaveValue("20");
    expect(screen.getByLabelText("Tech talks given")).toHaveValue("2");
    expect(screen.getByText("20+ students")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Old story")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "My published CV" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("saves the numbers and CV link only, and says so", async () => {
    const { onSave, dash } = renderTab();
    expect(save()).toHaveAttribute("aria-disabled", "true");
    const mentored = screen.getByLabelText("Students mentored");
    await userEvent.clear(mentored);
    await userEvent.type(mentored, "25");
    expect(screen.getByText("25+ students")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        yearsExperience: 3,
        studentsMentored: 25,
        techTalks: 2,
        resumeUrl: "/cv",
      }),
    );
    expect(dash.toast.success).toHaveBeenCalled();
  });

  it("refuses a number that isn't 1 or more, and points at it", async () => {
    const { onSave } = renderTab();
    const talks = screen.getByLabelText("Tech talks given");
    await userEvent.clear(talks);
    await userEvent.type(talks, "0");
    await userEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(talks).toHaveAttribute("aria-invalid", "true");
    expect(talks).toHaveFocus();
    expect(screen.getByText("A whole number, 1 or more.")).toBeInTheDocument();
  });

  it("links another CV file, and asks for one before saving", async () => {
    const { onSave } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Another file" }));
    await userEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Add a PDF or a link");
    await userEvent.type(screen.getByLabelText("CV file"), "https://x.test/cv.pdf");
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ resumeUrl: "https://x.test/cv.pdf" }),
      ),
    );
  });

  it("keeps the form open with the message when the save fails", async () => {
    const { dash } = renderTab({ onSave: vi.fn(async () => Promise.reject(new Error("offline"))) });
    await userEvent.type(screen.getByLabelText("Years building"), "4");
    await userEvent.click(save());
    await waitFor(() =>
      expect(dash.toast.error).toHaveBeenCalledWith("Couldn't save the About page: offline."),
    );
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("only reads on the public dashboard", () => {
    renderTab({ isReadOnly: true });
    expect(screen.getByLabelText("Years building")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /Save changes/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Another file" })).toBeDisabled();
  });
});
