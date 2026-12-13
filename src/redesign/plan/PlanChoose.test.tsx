import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PlanPage } from "@/services/api/maintenancePlan";
import PlanChoose from "./PlanChoose";

const PAGE: PlanPage = {
  quoteNumber: "Q-2026-0001",
  title: "Online store",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  currency: "GHS",
  plans: [
    { id: "basic", name: "Basic care", monthlyMinor: 30000, yearlyMinor: null, includes: "" },
  ],
  freeEndsAt: "2027-01-19",
  startsOn: "2027-01-19",
  plan: null,
  payable: false,
  dueOn: null,
  savedCard: false,
  stopsOn: null,
  chargePending: false,
  switchConsent: null,
  billing: "on",
  consentTexts: { basic: { month: "Charge GHS 300.00 every month until I cancel.", year: null } },
};

describe("PlanChoose", () => {
  it("while starting, Start plan stays focusable (aria-disabled) and presses send nothing", () => {
    const onChoose = vi.fn();
    render(
      <MemoryRouter>
        <PlanChoose page={PAGE} busy disabled={false} onChoose={onChoose} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    const go = screen.getByRole("button", { name: /Starting your plan/ });
    expect(go).toHaveAttribute("aria-disabled", "true");
    expect(go).not.toBeDisabled();
    fireEvent.click(go);
    expect(onChoose).not.toHaveBeenCalled();
  });
});
