import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Certification, Project } from "@/types";

const project = { $id: "p1", title: "Shop", $createdAt: "2026-10-01T00:00:00.000Z" } as Project;
const certification = {
  $id: "c1",
  title: "Cloud Practitioner",
  issuer: "AWS",
  $createdAt: "2026-10-01T00:00:00.000Z",
} as Certification;
const deleteProject = vi.fn(async (_id: string) => {});
const deleteCertification = vi.fn(async (_id: string) => {});

vi.mock("@/services/api", () => ({
  getMessages: vi.fn(async () => []),
  getSkills: vi.fn(async () => []),
  getProjects: vi.fn(async () => [project]),
  getCertifications: vi.fn(async () => [certification]),
  getGallery: vi.fn(async () => []),
  getEducation: vi.fn(async () => []),
  getJourney: vi.fn(async () => []),
  getAbout: vi.fn(async () => null),
  getBlogPosts: vi.fn(async () => []),
  getTestimonials: vi.fn(async () => []),
  getSiteViews: vi.fn(async () => 0),
  getStorageStats: vi.fn(() => new Promise(() => {})),
  deleteProject: (id: string) => deleteProject(id),
  deleteCertification: (id: string) => deleteCertification(id),
}));

vi.mock("@/services/api/bookings", () => ({ getBookings: vi.fn(async () => []) }));

import { AdminDashboard } from "./index";

// The open tab lives in the address, so each test starts on its tab.
const renderOn = (tab: string) =>
  render(
    <MemoryRouter initialEntries={[`/admin/dashboard?tab=${tab}`]}>
      <AdminDashboard onLogout={() => {}} />
    </MemoryRouter>,
  );

// A project's Delete is in its drawer: open the row, then press Delete.
const openProjectDelete = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /^Shop/ }));
  const drawer = await screen.findByRole("dialog", { name: "Edit project" });
  fireEvent.click(within(drawer).getByRole("button", { name: "Delete project" }));
};

// Same for a certification.
const openCertDelete = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /^Cloud Practitioner/ }));
  const drawer = await screen.findByRole("dialog", { name: "Edit certification" });
  fireEvent.click(within(drawer).getByRole("button", { name: "Delete certification" }));
};

// Regression: useAdminData calls useConfirm() from inside AdminDashboard, so
// the provider has to sit above that component. When it sat below, the hook got
// the context default and every Projects delete was cancelled with no dialog.
describe("AdminDashboard delete confirmation", () => {
  beforeEach(() => {
    deleteProject.mockClear();
    deleteCertification.mockClear();
  });

  it("asks before deleting a project, and deletes it once confirmed", async () => {
    renderOn("projects");
    await openProjectDelete();

    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "Shop"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith("p1"));
    // The drawer of a project that no longer exists closes.
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit project" })).not.toBeInTheDocument(),
    );
  });

  it("asks before deleting a certification, and deletes it once confirmed", async () => {
    renderOn("certifications");
    await openCertDelete();

    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "Cloud Practitioner"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete certification" }));
    await waitFor(() => expect(deleteCertification).toHaveBeenCalledWith("c1"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit certification" })).not.toBeInTheDocument(),
    );
  });

  it("shows an error when a confirmed certification delete fails", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    deleteCertification.mockImplementationOnce(async () => {
      throw new Error("network down");
    });
    try {
      renderOn("certifications");
      await openCertDelete();

      const dialog = await screen.findByRole("alertdialog", {
        name: 'Delete "Cloud Practitioner"?',
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete certification" }));

      // The toast, and its announcement for screen readers.
      expect(
        (await screen.findAllByText("Couldn't delete the certification. Try again.")).length,
      ).toBeGreaterThan(0);
      // The drawer stays open, so she can try again.
      expect(screen.getByRole("dialog", { name: "Edit certification" })).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
      consoleError.mockRestore();
    }
  });

  it("deletes nothing when the dialog is cancelled", async () => {
    renderOn("projects");
    await openProjectDelete();

    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "Shop"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteProject).not.toHaveBeenCalled();
    // Cancelling keeps the project open where it was.
    expect(screen.getByRole("dialog", { name: "Edit project" })).toBeInTheDocument();
  });
});
