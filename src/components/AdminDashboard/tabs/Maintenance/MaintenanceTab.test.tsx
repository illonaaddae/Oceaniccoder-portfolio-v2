import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlanDetail, PlanRow } from "@/services/api/maintenanceAdmin";

const quoteAdmin = vi.fn();
const confirm = vi.fn();
vi.mock("@/services/api/quotes", () => ({
  quoteAdmin: (...a: unknown[]) => quoteAdmin(...a),
}));
vi.mock("../../ConfirmContext", async (orig) => ({
  ...(await orig<object>()),
  useConfirm: () => confirm,
}));

import MaintenanceTab from "./MaintenanceTab";
import { DashContext, type DashActions } from "../../shell/DashContext";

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

let dash: DashActions;
function renderTab(theme: "light" | "dark" = "light") {
  dash = { toast: { success: vi.fn(), error: vi.fn() }, refreshWaiting: vi.fn() };
  return render(
    <DashContext.Provider value={dash}>
      <MaintenanceTab theme={theme} />
    </DashContext.Provider>,
  );
}

const list = () => screen.findByRole("list", { name: "Plans" });
const rowOf = async (client: string) =>
  within(await list()).getByRole("button", { name: new RegExp(`^${client},`) });
/** Opens a plan's drawer from its row, waits for its detail, and returns the drawer. */
const openPlan = async (client: string) => {
  await userEvent.click(await rowOf(client));
  const drawer = screen.getByRole("dialog", { name: client });
  await within(drawer).findByText(/Period 1 · GHS/);
  return drawer;
};
const pill = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Show plans" })).getByRole("button", { name });

beforeEach(() => {
  // Dates in the current year drop the year, so the fixtures' 2027 dates
  // read the same whatever day the tests run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T10:00:00"));
  quoteAdmin.mockReset();
  confirm.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MaintenanceTab", () => {
  it("lists plans overdue first, with each one's plan, price, status and next date", async () => {
    answer();
    renderTab();
    const items = within(await list()).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Ama Owusu");
    expect(items[0]).toHaveTextContent("Overdue");
    expect(items[1]).toHaveTextContent("Card ending 4081");
    expect(items[1]).toHaveTextContent("GHS 400.00 a month");
    expect(items[1]).toHaveTextContent("Due 25 Mar 2027");
    expect(items[2]).toHaveTextContent("Yaw Boateng");
    expect(items[2]).toHaveTextContent("Cancelled");
    expect(screen.getByRole("heading", { level: 1, name: "Maintenance" })).toBeInTheDocument();
    expect(screen.getByText("2 current plans, 1 overdue")).toBeInTheDocument();
  });

  it("counts current, overdue and ended plans as bare numbers", async () => {
    answer();
    renderTab();
    await list();
    expect(
      within(screen.getByRole("group", { name: "Current plans" })).getByText("2"),
    ).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Overdue" })).getByText("1")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Ended" })).getByText("1")).toBeTruthy();
    const next = within(screen.getByRole("group", { name: "Next payment" }));
    expect(next.getByText("25 Mar 2027")).toBeInTheDocument();
    expect(next.getByText("Kofi Mensah · GHS 400.00")).toBeInTheDocument();
  });

  it("filters by current, overdue and ended, and by search", async () => {
    answer();
    renderTab();
    await list();
    expect(pill(/^All\s*3$/)).toBeInTheDocument();
    await userEvent.click(pill(/^Ended\s*1$/));
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(1);
    expect(within(await list()).getByText("Yaw Boateng")).toBeInTheDocument();
    await userEvent.click(pill(/^Overdue\s*1$/));
    expect(within(await list()).getByText("Ama Owusu")).toBeInTheDocument();
    await userEvent.click(pill(/^All/));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search plans" }), "kofi");
    expect(within(await list()).getAllByRole("listitem")).toHaveLength(1);
    expect(pill(/^All\s*1$/)).toBeInTheDocument();
  });

  it("sorts by a column name, and from the phone Sort by", async () => {
    answer();
    renderTab();
    await list();
    await userEvent.click(screen.getByRole("button", { name: /^Client, sort$/ }));
    const names = () =>
      within(screen.getByRole("list", { name: "Plans" }))
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".cw-name")?.textContent);
    expect(names()).toEqual(["Ama Owusu", "Kofi Mensah", "Yaw Boateng"]);
    expect(screen.getByText(/Sorted by client, A to Z\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: /Sort by/ }));
    await userEvent.click(screen.getByRole("option", { name: "Sort: Next" }));
    expect(names()).toEqual(["Ama Owusu", "Kofi Mensah", "Yaw Boateng"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Order: soonest first. Change to latest first" }),
    );
    expect(names()[0]).toBe("Yaw Boateng");
  });

  it("says when billing is paused", async () => {
    answer({ billing: "off" });
    renderTab("dark");
    expect(await screen.findByText(/Billing is paused/)).toBeInTheDocument();
  });

  it("says when the billing setting has a value that pauses billing", async () => {
    answer({ billing: "invalid" });
    renderTab();
    expect(await screen.findByText(/MAINTENANCE_BILLING has a value/)).toBeInTheDocument();
  });

  it("shows an empty state, and a load error", async () => {
    answer({ rows: [] });
    const { unmount } = renderTab();
    expect(await screen.findByText("No maintenance plans yet")).toBeInTheDocument();
    expect(screen.getByText(/offer email after launch/)).toBeInTheDocument();
    unmount();
    quoteAdmin.mockRejectedValue(new Error("Server down"));
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent("Server down");
  });

  it("opens a plan in the drawer with its details, payments and what happened", async () => {
    answer();
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    expect(drawer).toHaveTextContent("GHS 400.00 a month");
    expect(drawer).toHaveTextContent(/Stops on 4 Mar 2027/);
    expect(within(drawer).getByText("Payment missed (period 3)")).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "plan@example.com" })).toHaveAttribute(
      "href",
      "mailto:plan@example.com",
    );
    expect(quoteAdmin).toHaveBeenCalledWith("planDetail", { quoteId: "q2", planRecordId: "mp-2" });
  });

  it("sends the pay link again, reads out progress and toasts the result", async () => {
    const send = vi.fn(() => detailOf(overdue, { emailed: true }));
    answer({}, { planSendLink: send });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Send pay link again/ }));
    expect(send).toHaveBeenCalledWith({ quoteId: "q2", planRecordId: "mp-2" });
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Pay link sent to the client."),
    );
    // The result is the toast's to announce; the drawer's status only reads progress.
    expect(within(drawer).getByRole("status")).toHaveTextContent("");
  });

  it("records a bank transfer with its reference", async () => {
    const mark = vi.fn(() => detailOf(row()));
    answer({}, { planMarkPaid: mark });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    const toggle = within(drawer).getByRole("button", { name: /^Mark paid/ });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const form = within(drawer).getByRole("form", { name: "Record a payment for period 3" });
    expect(form).toHaveFocus();
    await userEvent.click(within(form).getByRole("button", { name: /Record GHS/ }));
    expect(within(form).getByLabelText("Reference")).toHaveAccessibleDescription(
      "Enter the transfer reference.",
    );
    expect(mark).not.toHaveBeenCalled();
    await userEvent.type(within(form).getByLabelText("Reference"), "GCB-12345");
    await userEvent.click(
      within(form).getByRole("button", { name: /Record GHS 400\.00 for period 3/ }),
    );
    expect(mark).toHaveBeenCalledWith({
      quoteId: "q2",
      planRecordId: "mp-2",
      method: "bank",
      reference: "GCB-12345",
    });
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Payment recorded and the plan restarted."),
    );
  });

  it("records Mobile Money when picked", async () => {
    const mark = vi.fn(() => detailOf(row()));
    answer({}, { planMarkPaid: mark });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /^Mark paid/ }));
    await userEvent.click(within(drawer).getByRole("combobox", { name: /Paid by/ }));
    await userEvent.click(screen.getByRole("option", { name: "Mobile Money" }));
    await userEvent.type(within(drawer).getByLabelText("Reference"), "MM-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Record GHS/ }));
    expect(mark).toHaveBeenCalledWith(expect.objectContaining({ method: "momo" }));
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
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /^Mark paid/ }));
    await userEvent.type(within(drawer).getByLabelText("Reference"), "R1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Record GHS/ }));
    const alert = await within(drawer).findByRole("alert");
    expect(alert).toHaveTextContent("This period is already paid.");
    await waitFor(() => expect(alert).toHaveFocus());
    expect(within(drawer).getByLabelText("Reference")).toHaveValue("R1");
  });

  it("after Mark paid, closes the form and puts focus on the plan's summary", async () => {
    answer({}, { planMarkPaid: () => detailOf(row()) });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /^Mark paid/ }));
    await userEvent.type(within(drawer).getByLabelText("Reference"), "GCB-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Record GHS/ }));
    await waitFor(() => expect(drawer.querySelector(".lp-sum")).toHaveFocus());
    expect(within(drawer).queryByRole("form")).toBeNull();
    expect(dash.toast.success).toHaveBeenCalledWith("Payment recorded and the plan restarted.");
  });

  it("puts focus back on Mark paid when the form is cancelled", async () => {
    answer();
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    const toggle = within(drawer).getByRole("button", { name: /^Mark paid/ });
    await userEvent.click(toggle);
    await userEvent.click(within(drawer).getByRole("button", { name: "Cancel" }));
    expect(within(drawer).queryByRole("form")).toBeNull();
    await waitFor(() => expect(toggle).toHaveFocus());
  });

  it("reads out that an action is under way", async () => {
    let finish: (v: unknown) => void = () => {};
    answer({}, { planSendLink: () => new Promise((r) => (finish = r)) });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Send pay link again/ }));
    expect(within(drawer).getByRole("status")).toHaveTextContent("Sending the pay link…");
    finish(detailOf(overdue));
    await waitFor(() => expect(within(drawer).getByRole("status")).toHaveTextContent(""));
  });

  it("cancels only after the owner confirms", async () => {
    const cancel = vi.fn(() => detailOf(row({}, { status: "cancelled" })));
    answer({}, { planCancel: cancel });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    confirm.mockResolvedValueOnce(false);
    await userEvent.click(within(drawer).getByRole("button", { name: /Cancel plan/ }));
    expect(cancel).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await userEvent.click(within(drawer).getByRole("button", { name: /Cancel plan/ }));
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        variant: "danger",
        message: "Cancel Ama Owusu's Care plan?",
        cancelLabel: "Keep plan",
      }),
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Plan cancelled. The client was emailed."),
    );
  });

  it("keeps the drawer on a cancelled plan as it moves to Ended", async () => {
    const cancelled = row(
      { ...overdue, current: true },
      { ...overdue.plan, status: "cancelled", cancelledAt: "2027-02-26T09:00:00Z" },
    );
    let rows = [overdue, row(), ended];
    quoteAdmin.mockImplementation(async (action: string) => {
      if (action === "listPlans") return { billing: "on", rows };
      if (action === "planCancel") {
        rows = [row(), ended, cancelled];
        return { ...detailOf(cancelled), emailed: true };
      }
      return detailOf(rows.find((r) => r.clientName === "Ama Owusu") || overdue);
    });
    confirm.mockResolvedValue(true);
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Cancel plan/ }));
    await waitFor(() => expect(pill(/^Ended\s*2$/)).toBeInTheDocument());
    const still = screen.getByRole("dialog", { name: "Ama Owusu" });
    expect(still).toHaveTextContent("Cancelled");
    expect(within(still).queryByRole("button", { name: /Cancel plan/ })).toBeNull();
    await waitFor(() => expect(still.querySelector(".lp-sum")).toHaveFocus());
  });

  it("says so when the cancel email didn't send", async () => {
    answer({}, { planCancel: () => ({ ...detailOf(overdue), emailed: false }) });
    confirm.mockResolvedValue(true);
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Cancel plan/ }));
    await waitFor(() =>
      expect(dash.toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/email to the client didn't send/),
      ),
    );
  });

  it("offers no actions on an ended plan", async () => {
    answer({}, { planDetail: () => detailOf(ended) });
    renderTab();
    const drawer = await openPlan("Yaw Boateng");
    expect(within(drawer).queryByRole("button", { name: /Cancel plan/ })).toBeNull();
    expect(within(drawer).queryByRole("button", { name: /Send pay link again/ })).toBeNull();
    expect(within(drawer).queryByRole("button", { name: /^Mark paid/ })).toBeNull();
  });

  it("ties an empty reference error to the field and focuses it", async () => {
    answer();
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /^Mark paid/ }));
    await userEvent.click(within(drawer).getByRole("button", { name: /Record GHS/ }));
    const input = within(drawer).getByLabelText("Reference");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter the transfer reference.");
    expect(input).toHaveFocus();
  });

  it("does nothing on another action while one is running", async () => {
    let finish: (v: unknown) => void = () => {};
    answer({}, { planSendLink: () => new Promise((r) => (finish = r)) });
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Send pay link again/ }));
    await userEvent.click(within(drawer).getByRole("button", { name: /Cancel plan/ }));
    await userEvent.click(within(drawer).getByRole("button", { name: /^Mark paid/ }));
    expect(confirm).not.toHaveBeenCalled();
    expect(within(drawer).queryByLabelText("Reference")).toBeNull();
    finish(detailOf(overdue));
  });

  it("reloads the plan and the list when an action is refused", async () => {
    answer(
      {},
      {
        planSendLink: () => {
          throw Object.assign(new Error("Nothing is due on this plan right now."), { status: 409 });
        },
      },
    );
    renderTab();
    const drawer = await openPlan("Ama Owusu");
    await userEvent.click(within(drawer).getByRole("button", { name: /Send pay link again/ }));
    await within(drawer).findByText("Nothing is due on this plan right now.");
    await waitFor(() => {
      const names = quoteAdmin.mock.calls.map((c) => c[0]);
      expect(names.filter((n) => n === "listPlans")).toHaveLength(2);
      expect(names.filter((n) => n === "planDetail")).toHaveLength(2);
    });
  });
});
