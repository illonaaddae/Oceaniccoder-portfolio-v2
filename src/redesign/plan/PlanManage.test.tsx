import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { ClientPlan, PlanPage } from "@/services/api/maintenancePlan";
import PlanManage from "./PlanManage";

const PLAN: ClientPlan = {
  id: "p1",
  seq: 1,
  planId: "basic",
  name: "Basic care",
  period: "month",
  amountMinor: 30000,
  currency: "GHS",
  method: "invoice",
  status: "active",
  startsOn: "2027-01-19",
  periodsPaid: 1,
  paidThrough: "2027-02-19",
  consent: null,
  card: null,
  cancelAt: null,
  cancelledAt: null,
  startedAt: null,
  note: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};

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
  plan: PLAN,
  payable: true,
  dueOn: "2027-02-19",
  savedCard: false,
  stopsOn: null,
  chargePending: false,
  switchConsent: null,
  billing: "on",
  consentTexts: {},
};

function renderManage({ busy = false, onPay = vi.fn() } = {}) {
  const view = render(
    <MemoryRouter>
      <PlanManage
        page={PAGE}
        plan={PLAN}
        busy={busy}
        payDisabled={false}
        preview={false}
        paused={false}
        onPay={onPay}
        onCancel={vi.fn()}
        onSwitch={vi.fn()}
      />
    </MemoryRouter>,
  );
  return { ...view, onPay };
}

const payButton = () => screen.getByRole("button", { name: /^Pay GHS/ });

describe("PlanManage paying", () => {
  it("Change moves focus into the receipt email field", () => {
    renderManage();
    fireEvent.click(screen.getByRole("button", { name: /Change receipt email/ }));
    expect(screen.getByRole("textbox", { name: "Email for the receipt" })).toHaveFocus();
  });

  it("with Mobile Money and no network, Pay says why it can't go yet and sends nothing", () => {
    const { onPay } = renderManage();
    fireEvent.click(screen.getByRole("radio", { name: /Mobile Money/ }));
    const pay = payButton();
    expect(pay).toHaveAttribute("aria-disabled", "true");
    expect(pay).not.toBeDisabled();
    expect(pay).toHaveAccessibleDescription("Choose your network to pay with Mobile Money.");
    fireEvent.click(pay);
    expect(onPay).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: /MTN MoMo/ }));
    expect(payButton()).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Choose your network to pay with Mobile Money.")).toBeNull();
    fireEvent.click(payButton());
    expect(onPay).toHaveBeenCalledWith({
      email: "kofi@example.com",
      channel: "momo",
      network: "mtn",
    });
  });

  it("while busy, Pay stays focusable (aria-disabled) and presses send nothing", () => {
    const { onPay } = renderManage({ busy: true });
    const pay = screen.getByRole("button", { name: /Opening the secure window/ });
    expect(pay).toHaveAttribute("aria-disabled", "true");
    expect(pay).not.toBeDisabled();
    fireEvent.click(pay);
    expect(onPay).not.toHaveBeenCalled();
  });
});
