import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlanDetail, PlanRow } from "@/services/api/maintenanceAdmin";

const quoteAdmin = vi.fn();
const confirm = vi.fn();
vi.mock("@/services/api/quotes", () => ({
  quoteAdmin: (...a: unknown[]) => quoteAdmin(...a),
}));
vi.mock("../../ConfirmContext", () => ({ useConfirm: () => confirm }));

import MaintenanceTab from "./MaintenanceTab";

const row = (over: Partial<PlanRow> = {}, plan: Partial<PlanRow["plan"]> = {}): PlanRow =>
  ({
    quoteId: "q1",
    quoteNumber: "Q-2026-0001",
    title: "Tour site",
    clientName: "Kofi Mensah",
    current: true,
    nextOn: "2027-03-25",
    stopsOn: null,
    ...over,
    plan: {
      id: "mp-1",
      seq: 1,
      planId: "care",
      name: "Care",
      period: "month",
      amountMinor: 40000,
      currency: "GHS",
      method: "card",
      status: "active",
      startsOn: "2027-01-25",
      periodsPaid: 2,
      paidThrough: "2027-03-25",
      card: { brand: "visa", last4: "4081", expMonth: "12", expYear: "2030" },
      cancelAt: null,
      cancelledAt: null,
      dunning: null,
      clientEmail: "plan@example.com",
      ...plan,
    },
  }) as PlanRow;

const overdue = row(
  { quoteId: "q2", clientName: "Ama Owusu", nextOn: "2027-02-25", stopsOn: "2027-03-04" },
  { id: "mp-2", status: "overdue", dunning: { period: 3, since: "2027-02-25", reminders: 0 } },
);
const ended = row(
  { quoteId: "q3", clientName: "Yaw Boateng", current: false, nextOn: null },
  { id: "mp-3", status: "cancelled", cancelledAt: "2027-01-10T10:00:00Z" },
);

const detailOf = (r: PlanRow, over: Partial<PlanDetail> = {}): PlanDetail => ({
  row: r,
  payments: [
    {
      id: "pay-1",
      period: 1,
      amountMinor: 40000,
      currency: "GHS",
      method: "card",
      status: "success",
      paystackReference: "REF-1",
      paidAt: "2027-01-25T10:00:00Z",
    },
  ],
  events: [{ at: "2027-02-25", text: "Payment missed (period 3)" }],
  ...over,
});

function answer(
  list: { billing?: string; rows?: PlanRow[] } = {},
  actions: Record<string, (input: Record<string, unknown>) => unknown> = {},
) {
  quoteAdmin.mockImplementation(async (action: string, input: Record<string, unknown> = {}) => {
    if (action === "listPlans") return { billing: "on", rows: [overdue, row(), ended], ...list };
    if (actions[action]) return actions[action](input);
    if (action === "planDetail") return detailOf(overdue);
    throw new Error(`unexpected ${action}`);
  });
}

const openDetails = async (name: RegExp) => {
  await userEvent.click(await screen.findByRole("button", { name }));
};

beforeEach(() => {
  quoteAdmin.mockReset();
  confirm.mockReset();
});

describe("MaintenanceTab", () => {
  it("lists current plans with overdue first, and ended plans apart", async () => {
    answer();
    render(<MaintenanceTab theme="light" />);
    const current = await screen.findByRole("region", { name: /Current plans \(2\)/ });
    const items = within(current).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Ama Owusu");
    expect(items[0]).toHaveTextContent("Overdue");
    expect(items[0]).toHaveTextContent(/Stops on 4 Mar 2027/);
    expect(items[1]).toHaveTextContent("Card ending 4081");
    expect(items[1]).toHaveTextContent(/Next payment 25 Mar 2027/);
    const past = screen.getByRole("region", { name: /Ended plans \(1\)/ });
    expect(past).toHaveTextContent("Yaw Boateng");
    expect(past).toHaveTextContent("Cancelled");
  });

  it("says when billing is paused", async () => {
    answer({ billing: "off" });
    render(<MaintenanceTab theme="dark" />);
    expect(await screen.findByRole("status")).toHaveTextContent(/Billing is paused/);
  });

  it("shows an empty state, and a load error", async () => {
    answer({ rows: [] });
    const { unmount } = render(<MaintenanceTab theme="light" />);
    expect(await screen.findByText(/No maintenance plans yet/)).toBeInTheDocument();
    unmount();
    quoteAdmin.mockRejectedValue(new Error("Server down"));
    render(<MaintenanceTab theme="light" />);
    expect(await screen.findByText("Server down")).toBeInTheDocument();
  });

  it("opens a plan's payments and what happened", async () => {
    answer();
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Ama Owusu/);
    const toggle = screen.getByRole("button", { name: /Hide details for Ama Owusu/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText(/Period 1 · GHS/)).toBeInTheDocument();
    expect(screen.getByText("Payment missed (period 3)")).toBeInTheDocument();
    expect(quoteAdmin).toHaveBeenCalledWith("planDetail", { quoteId: "q2", planRecordId: "mp-2" });
  });

  it("sends the pay link again and announces it", async () => {
    const send = vi.fn(() => detailOf(overdue, { emailed: true }));
    answer({}, { planSendLink: send });
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Ama Owusu/);
    await userEvent.click(await screen.findByRole("button", { name: "Send pay link again" }));
    expect(send).toHaveBeenCalledWith({ quoteId: "q2", planRecordId: "mp-2" });
    expect(await screen.findByText("Pay link sent to the client.")).toBeInTheDocument();
  });

  it("records a bank transfer with its reference", async () => {
    const mark = vi.fn(() => detailOf(row()));
    answer({}, { planMarkPaid: mark });
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Ama Owusu/);
    await userEvent.click(await screen.findByRole("button", { name: "Mark paid" }));
    await userEvent.click(screen.getByRole("button", { name: /Record GHS/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the transfer reference.");
    expect(mark).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Reference"), "GCB-12345");
    await userEvent.click(screen.getByRole("button", { name: /Record GHS 400\.00 for period 3/ }));
    expect(mark).toHaveBeenCalledWith({
      quoteId: "q2",
      planRecordId: "mp-2",
      method: "bank",
      reference: "GCB-12345",
    });
    expect(await screen.findByText(/Payment recorded/)).toBeInTheDocument();
  });

  it("keeps the reference when recording fails, and focuses the error", async () => {
    answer(
      {},
      {
        planMarkPaid: () => {
          throw new Error("This period is already paid.");
        },
      },
    );
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Ama Owusu/);
    await userEvent.click(await screen.findByRole("button", { name: "Mark paid" }));
    await userEvent.type(screen.getByLabelText("Reference"), "R1");
    await userEvent.click(screen.getByRole("button", { name: /Record GHS/ }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This period is already paid.");
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByLabelText("Reference")).toHaveValue("R1");
  });

  it("cancels only after the owner confirms", async () => {
    const cancel = vi.fn(() => detailOf(row({}, { status: "cancelled" })));
    answer({}, { planCancel: cancel });
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Ama Owusu/);
    confirm.mockResolvedValueOnce(false);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    expect(cancel).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await userEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ variant: "danger", message: "Cancel Ama Owusu's Care plan?" }),
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Plan cancelled/)).toBeInTheDocument();
  });

  it("offers no actions on an ended plan", async () => {
    answer({}, { planDetail: () => detailOf(ended) });
    render(<MaintenanceTab theme="light" />);
    await openDetails(/Details for Yaw Boateng/);
    await screen.findByText(/Period 1 · GHS/);
    expect(screen.queryByRole("button", { name: "Cancel plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send pay link again" })).toBeNull();
  });
});
