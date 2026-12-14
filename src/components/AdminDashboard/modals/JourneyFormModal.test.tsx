import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Journey } from "@/types";
import { JourneyFormModal } from "./JourneyFormModal";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext, type DashActions } from "../shell/DashContext";

const NSS: Journey = {
  $id: "nss",
  role: "Software Engineer, National Service",
  company: "AmaliTech",
  period: "Nov 2025 - Oct 2026",
  location: "Accra, Ghana",
  description: "Built React features. Wrote tests.",
  achievements: ["Certified AWS Cloud Practitioner"],
  color: "from-green-500 to-oceanic-500",
  order: 1,
};

function renderForm(props: Partial<React.ComponentProps<typeof JourneyFormModal>> = {}) {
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
        <JourneyFormModal
          isOpen
          onClose={onClose}
          onSubmit={onSubmit}
          onDelete={onDelete}
          theme="light"
          editingJourney={NSS}
          {...props}
        />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  return { dash, onSubmit, onClose, onDelete };
}

describe("JourneyFormModal", () => {
  it("shows the role as the About page will, a sentence per line", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    const preview = screen.getByRole("group", { name: "On the About page" });
    expect(preview).toHaveTextContent("Nov 2025 – Oct 2026");
    expect(preview).toHaveTextContent("AmaliTech · Accra, Ghana");
    expect(within(preview).getByText("Wrote tests.")).toBeInTheDocument();
    expect(within(preview).getByRole("list", { name: "Achievements" })).toHaveTextContent(
      "Certified AWS Cloud Practitioner",
    );
  });

  it("saves the role, adding a typed achievement, and keeps colour and order", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Achievements" }), "Led a team");
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const saved = (onSubmit.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(saved).toMatchObject({
      role: "Software Engineer, National Service",
      period: "Nov 2025 - Oct 2026",
      achievements: ["Certified AWS Cloud Practitioner", "Led a team"],
    });
    expect(saved).not.toHaveProperty("color");
    expect(saved).not.toHaveProperty("order");
  });

  it("marks a role current", async () => {
    const { onSubmit } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Still working here" }));
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ period: "Nov 2025 - Present" }),
      ),
    );
  });

  it("asks for a start year before adding a role", async () => {
    const { onSubmit } = renderForm({ editingJourney: null });
    await userEvent.type(screen.getByRole("textbox", { name: "Role" }), "Engineer");
    await userEvent.type(screen.getByRole("textbox", { name: "Company" }), "Somewhere");
    await userEvent.click(screen.getByRole("button", { name: /Add role/ }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose the year you started");
  });

  it("asks before deleting, then deletes and says so", async () => {
    const { onDelete, dash } = renderForm();
    await userEvent.click(screen.getByRole("button", { name: /Delete role/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete role" }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("nss"));
    expect(dash.toast.success).toHaveBeenCalledWith(
      'Deleted "Software Engineer, National Service, AmaliTech".',
    );
  });
});
