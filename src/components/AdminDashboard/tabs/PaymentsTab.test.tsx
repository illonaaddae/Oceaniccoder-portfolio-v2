import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Payment } from "@/services/api/payments";

const getPayments = vi.fn();
const quoteAdmin = vi.fn();
const confirm = vi.fn();
vi.mock("@/services/api/payments", () => ({
  getPayments: () => getPayments(),
}));
vi.mock("@/services/api/quotes", () => ({
  quoteAdmin: (...a: unknown[]) => quoteAdmin(...a),
}));
vi.mock("../ConfirmContext", async (orig) => ({
  ...(await orig<object>()),
  useConfirm: () => confirm,
}));

import PaymentsTab from "./PaymentsTab";
import { DashContext, type DashActions } from "../shell/DashContext";

/** Opens a CustomSelect by its label and picks an option. */
async function pick(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(screen.getByRole("option", { name: option }));
}

// Read the clock once. Reading it per row lets a millisecond tick reorder rows that should tie.
const NOW = Date.now();
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

let seq = 0;
const pay = (over: Partial<Payment> = {}) =>
  ({
    $id: `p${++seq}`,
    $createdAt: minutesAgo(5),
    invoiceNumber: `INV-${seq}`,
    clientName: "Ama Owusu",
    clientEmail: "ama@example.com",
    amount: 100,
    currency: "GHS",
    method: "card",
    status: "success",
    paystackReference: `REF-${seq}`,
    ...over,
  }) as Payment;

const list = () => screen.getByRole("list", { name: "Payments" });
const pill = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Show payments" })).getByRole("button", { name });
const names = () =>
  within(list())
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);
/** Opens a payment's drawer from its row (rows are named by client), and returns the drawer. */
const openPayment = async (client: string, title: string) => {
  await userEvent.click(within(list()).getByRole("button", { name: new RegExp(`^${client},`) }));
  return screen.getByRole("dialog", { name: title });
};

let dash: DashActions;
async function renderTab(payments: Payment[], props: { onOpenQuote?: (id: string) => void } = {}) {
  getPayments.mockResolvedValue(payments);
  dash = { toast: { success: vi.fn(), error: vi.fn() }, refreshWaiting: vi.fn() };
  render(
    <DashContext.Provider value={dash}>
      <PaymentsTab theme="light" {...props} />
    </DashContext.Provider>,
  );
  await screen.findByRole("list", { name: "Payments" });
}

beforeEach(() => {
  seq = 0;
  getPayments.mockReset();
  quoteAdmin.mockReset();
  confirm.mockReset();
  confirm.mockResolvedValue(true);
});

describe("PaymentsTab", () => {
  it("lists each payment with client, method, network, amount and status", async () => {
    await renderTab([
      pay({ clientName: "Kofi Mensah", method: "momo", note: "network:mtn", amount: 1250 }),
    ]);
    const row = within(list()).getByRole("button", { name: /^Kofi Mensah,/ });
    expect(within(row).getAllByText(/MTN MoMo/).length).toBeGreaterThan(0);
    expect(within(row).getByText("Mobile Money")).toBeInTheDocument();
    expect(row).toHaveTextContent("GHS 1,250.00");
    expect(row).toHaveTextContent("Paid");
  });

  it("shows filter counts and hides abandoned attempts by default", async () => {
    await renderTab([
      pay({ clientName: "Paid Client" }),
      pay({ clientName: "Waiting Client", status: "pending" }),
      pay({ clientName: "Old Attempt", status: "pending", $createdAt: minutesAgo(45) }),
      pay({ clientName: "Failed Client", status: "failed" }),
    ]);
    expect(pill(/^All\s*3$/)).toBeInTheDocument();
    expect(pill(/^Paid\s*1$/)).toBeInTheDocument();
    expect(pill(/^Pending\s*1$/)).toBeInTheDocument();
    expect(pill(/^Failed\s*1$/)).toBeInTheDocument();
    expect(pill(/^Abandoned\s*1$/)).toBeInTheDocument();
    expect(pill(/^Archived\s*0$/)).toBeInTheDocument();
    expect(within(list()).queryByText("Old Attempt")).toBeNull();

    await userEvent.click(pill(/^Abandoned/));
    expect(within(list()).getByText("Old Attempt")).toBeInTheDocument();
    expect(within(list()).queryByText("Paid Client")).toBeNull();
  });

  it("filters by search text and by method", async () => {
    await renderTab([
      pay({ clientName: "Kofi Mensah", paystackReference: "Q-2026-0001-1-XYZ" }),
      pay({ clientName: "Ama Owusu", method: "bank" }),
    ]);
    const search = screen.getByRole("searchbox", { name: "Search payments" });
    await userEvent.type(search, "xyz");
    expect(within(list()).getByText("Kofi Mensah")).toBeInTheDocument();
    expect(within(list()).queryByText("Ama Owusu")).toBeNull();

    await userEvent.clear(search);
    await pick(/^Method/, "Bank Transfer");
    expect(within(list()).getByText("Ama Owusu")).toBeInTheDocument();
    expect(within(list()).queryByText("Kofi Mensah")).toBeNull();
  });

  it("sorts by a column name, and from the phone Sort by", async () => {
    await renderTab([
      pay({ clientName: "Small", amount: 10 }),
      pay({ clientName: "Big", amount: 900, $createdAt: minutesAgo(9) }),
    ]);
    expect(names()).toEqual(["Small", "Big"]);
    await userEvent.click(screen.getByRole("button", { name: /^Amount, sort$/ }));
    expect(names()).toEqual(["Big", "Small"]);
    expect(screen.getByText(/Sorted by amount, highest first\./)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Order: highest first. Change to lowest first" }),
    );
    expect(names()).toEqual(["Small", "Big"]);
    await pick(/Sort by/, "Sort: Client");
    expect(names()).toEqual(["Big", "Small"]);
  });

  it("archives a failed attempt after confirming, then restores it", async () => {
    await renderTab([
      pay({ clientName: "Paid Client" }),
      pay({ status: "failed", clientName: "Failed Client" }),
    ]);
    quoteAdmin.mockResolvedValue({ payment: { id: "p2", archivedAt: "2026-10-12T12:00:00Z" } });

    const drawer = await openPayment("Failed Client", "REF-2");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    expect(confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(quoteAdmin).toHaveBeenCalledWith("archivePayment", { id: "p2" }));
    await waitFor(() => expect(within(list()).queryByText("Failed Client")).toBeNull());
    expect(pill(/^Archived\s*1$/)).toBeInTheDocument();
    expect(dash.toast.success).toHaveBeenCalledWith("Archived REF-2.");
    // The drawer stays on the payment; Restore replaces Archive and takes focus.
    const restore = within(drawer).getByRole("button", { name: /Restore/ });
    await waitFor(() => expect(restore).toHaveFocus());

    quoteAdmin.mockResolvedValue({ payment: { id: "p2", archivedAt: null } });
    await userEvent.click(restore);
    expect(quoteAdmin).toHaveBeenLastCalledWith("restorePayment", { id: "p2" });
    await waitFor(() => expect(pill(/^Archived\s*0$/)).toBeInTheDocument());
    await waitFor(() =>
      expect(within(drawer).getByRole("button", { name: /Archive/ })).toHaveFocus(),
    );
  });

  it("does not archive when the confirmation is cancelled", async () => {
    confirm.mockResolvedValue(false);
    await renderTab([pay({ status: "failed" })]);
    const drawer = await openPayment("Ama Owusu", "REF-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(quoteAdmin).not.toHaveBeenCalled();
  });

  it("offers no archive on a successful payment, and says why", async () => {
    await renderTab([pay()]);
    const drawer = await openPayment("Ama Owusu", "REF-1");
    expect(within(drawer).queryByRole("button", { name: /Archive/ })).toBeNull();
    expect(drawer).toHaveTextContent("Paid payments stay on record and can't be archived.");
  });

  it.each([
    ["a duplicate charge", { status: "duplicate", paystackId: "99", note: "stage already paid" }],
    ["a captured mismatch", { status: "failed", paystackId: "99", note: "underpaid" }],
  ] as const)("offers no archive on %s, and says money was taken", async (_name, over) => {
    await renderTab([pay(over as Partial<Payment>)]);
    const drawer = await openPayment("Ama Owusu", "REF-1");
    expect(within(drawer).queryByRole("button", { name: /Archive/ })).toBeNull();
    expect(drawer).toHaveTextContent(/Money was taken/);
  });

  it("keeps a paid row with a stray archivedAt visible and not marked archived", async () => {
    await renderTab([pay({ archivedAt: "2026-10-11T00:00:00Z", paystackId: "4455" })]);
    expect(pill(/^Paid\s*1$/)).toBeInTheDocument();
    expect(pill(/^Archived\s*0$/)).toBeInTheDocument();
    const drawer = await openPayment("Ama Owusu", "REF-1");
    const record = within(drawer).getByLabelText("Record details for REF-1");
    expect(within(record).queryByText("Archived")).toBeNull();
  });

  it("leaves empty record facts out, and hides the network marker note", async () => {
    await renderTab([pay({ method: "momo", note: "network:mtn", paystackReference: "R-9" })]);
    const drawer = await openPayment("Ama Owusu", "R-9");
    const record = within(drawer).getByLabelText("Record details for R-9");
    expect(within(record).getByText("R-9")).toBeInTheDocument();
    for (const gone of ["Channel", "Paystack ID", "Note", "Recorded by", "Archived"])
      expect(within(record).queryByText(gone)).toBeNull();
    expect(within(drawer).queryByText("network:mtn")).toBeNull();
  });

  it("shows when an archived payment was archived", async () => {
    await renderTab([
      pay({ clientName: "Kept" }),
      pay({ status: "failed", archivedAt: "2026-10-11T09:30:00Z" }),
    ]);
    await userEvent.click(pill(/^Archived/));
    const drawer = await openPayment("Ama Owusu", "REF-2");
    const record = within(drawer).getByLabelText("Record details for REF-2");
    expect(within(record).getByText("Archived")).toBeInTheDocument();
    expect(within(record).getByText(/11 Oct 2026/)).toBeInTheDocument();
  });

  it("shows the server's message when archiving fails", async () => {
    await renderTab([pay({ status: "failed" })]);
    quoteAdmin.mockImplementation(async () => {
      throw new Error("Sign in again.");
    });
    const drawer = await openPayment("Ama Owusu", "REF-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("Sign in again.");
  });

  it("opens the quote a payment belongs to", async () => {
    const onOpenQuote = vi.fn();
    await renderTab([pay({ quoteId: "q1", quoteNumber: "Q-2026-0001" })], { onOpenQuote });
    const drawer = await openPayment("Ama Owusu", "REF-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Open quote/ }));
    expect(onOpenQuote).toHaveBeenCalledWith("q1");
  });

  it("copies the reference and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await renderTab([pay()]);
    const drawer = await openPayment("Ama Owusu", "REF-1");
    await userEvent.click(within(drawer).getByRole("button", { name: /Copy reference/ }));
    await waitFor(() => expect(dash.toast.success).toHaveBeenCalledWith("Copied REF-1."));
  });

  it("shows everything stored on a payment in its drawer", async () => {
    await renderTab([pay({ paystackId: "4455", recordedBy: "illona@oceaniccoder.dev" })]);
    const drawer = await openPayment("Ama Owusu", "REF-1");
    const record = within(drawer).getByLabelText("Record details for REF-1");
    expect(within(record).getByText("4455")).toBeInTheDocument();
    expect(within(record).getByText("illona@oceaniccoder.dev")).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "ama@example.com" })).toHaveAttribute(
      "href",
      "mailto:ama@example.com",
    );
  });

  it("pages at 15 rows and goes back to page 1 when the filter changes", async () => {
    await renderTab(
      Array.from({ length: 20 }, (_, i) =>
        pay({ clientName: `Client ${i + 1}`, $createdAt: minutesAgo(5 + i) }),
      ),
    );
    expect(screen.getByText(/^Showing \d/)).toHaveTextContent("Showing 1–15 of 20");
    expect(within(list()).queryByText("Client 16")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(within(list()).getByText("Client 16")).toBeInTheDocument();
    expect(within(list()).queryByText("Client 1")).toBeNull();

    await userEvent.click(pill(/^Paid/));
    expect(screen.getByText(/^Showing \d/)).toHaveTextContent("Showing 1–15 of 20");
  });

  it("counts payments awaiting money as a bare number under its label", async () => {
    await renderTab([
      pay({ status: "pending", amount: 70 }),
      pay({ status: "pending", amount: 30 }),
    ]);
    const awaiting = within(screen.getByRole("group", { name: "Awaiting payment" }));
    expect(awaiting.getByText("2")).toBeInTheDocument();
    expect(awaiting.queryByText(/payments/)).toBeNull();
    expect(awaiting.getByText("GHS 100.00")).toBeInTheDocument();
  });

  it("totals money received per currency, never mixed", async () => {
    await renderTab([
      pay({ amount: 100, currency: "GHS" }),
      pay({ amount: 50, currency: "GHS" }),
      pay({ amount: 20, currency: "USD" }),
      pay({ amount: 999, currency: "GHS", status: "failed" }),
    ]);
    const allTime = screen.getByRole("group", { name: "Received all time" });
    expect(within(allTime).getByText("GHS 150.00")).toBeInTheDocument();
    expect(within(allTime).getByText("USD 20.00")).toBeInTheDocument();
    expect(within(allTime).queryByText(/170/)).toBeNull();
  });

  it("leads with cedis and shows the dollar total smaller", async () => {
    await renderTab([pay({ amount: 10, currency: "GHS" }), pay({ amount: 500, currency: "USD" })]);
    const allTime = screen.getByRole("group", { name: "Received all time" });
    const lines = [...allTime.querySelectorAll(".lp-kpi-line")];
    expect(lines.map((l) => l.textContent)).toEqual(["GHS 10.00", "USD 500.00"]);
    expect(lines[0]).not.toHaveAttribute("data-minor");
    expect(lines[1]).toHaveAttribute("data-minor");
  });
});
