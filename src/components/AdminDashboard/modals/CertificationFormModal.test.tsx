import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Certification } from "@/types";

vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label }: { label?: string }) => <div data-testid="image-upload">{label}</div>,
}));

import { CertificationFormModal } from "./CertificationFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const CERT = {
  $id: "c1",
  title: "Learn Linux",
  issuer: "Boot.dev",
  date: "September 2026",
  platform: "Boot.dev",
  certificationType: "Course Completion",
  credential: "2234490f",
  skills: ["Bash"],
  verifyLink: "https://example.com/verify",
} as Certification;

function renderForm(props: Partial<React.ComponentProps<typeof CertificationFormModal>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSubmit = vi.fn(async () => {});
  const onClose = vi.fn();
  render(
    <DashContext.Provider value={dash}>
      <ConfirmProvider>
        <CertificationFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          theme="light"
          editingCertification={CERT}
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose };
}

describe("CertificationFormModal", () => {
  it("fills the form from the certificate, one part at a time", async () => {
    renderForm();
    expect(screen.getByLabelText("Title")).toHaveValue("Learn Linux");
    expect(screen.getByRole("combobox", { name: /^Type/ })).toHaveTextContent("Course Completion");
    expect(screen.getByLabelText("Verify link")).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Links and file" }));
    expect(screen.getByLabelText("Verify link")).toHaveValue("https://example.com/verify");
  });

  it("saves every part and keeps the month and year as the site shows them", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Learn Linux",
        date: "September 2026",
        verifyLink: "https://example.com/verify",
        skills: ["Bash"],
      }),
    );
  });

  it("keeps a year-only date as a year", async () => {
    const { onSubmit } = renderForm({ editingCertification: { ...CERT, date: "2025" } });
    expect(screen.getByRole("combobox", { name: /^Year earned/ })).toHaveTextContent("2025");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ date: "2025" })),
    );
  });

  it("asks for a name when the type is another one", async () => {
    renderForm({ editingCertification: null });
    await userEvent.click(screen.getByRole("combobox", { name: /^Type/ }));
    await userEvent.click(screen.getByRole("option", { name: "Another type" }));
    expect(screen.getByLabelText("Type name")).toBeInTheDocument();
  });

  it("keeps the drawer open when the save fails", async () => {
    const onSubmit = vi.fn(async () => {
      throw new Error("offline");
    });
    const { onClose } = renderForm({ onSubmit });
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("deletes from the drawer, and a cancelled confirm is not an error", async () => {
    const onDelete = vi.fn(async () => {
      throw new Error("cancelled");
    });
    const { dash, onClose } = renderForm({ onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete certification" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("c1"));
    expect(dash.toast.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
