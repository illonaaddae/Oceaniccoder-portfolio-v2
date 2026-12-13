import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const getInvoices = vi.fn();
const updateInvoice = vi.fn();
const createPayment = vi.fn();
const getPaymentsForInvoice = vi.fn();
const quoteAdmin = vi.fn();
const confirm = vi.fn();
vi.mock("@/services/api/invoices", () => ({
  getInvoices: () => getInvoices(),
  updateInvoice: (...a: unknown[]) => updateInvoice(...a),
}));
vi.mock("@/services/api/payments", () => ({
  createPayment: (...a: unknown[]) => createPayment(...a),
  getPaymentsForInvoice: (n: string) => getPaymentsForInvoice(n),
}));
vi.mock("@/services/api/adminHeaders", () => ({ adminHeaders: vi.fn().mockResolvedValue({}) }));
vi.mock("@/services/api/quotes", () => ({
  quoteAdmin: (...a: unknown[]) => quoteAdmin(...a),
}));
vi.mock("../ConfirmContext", async (orig) => ({
  ...(await orig<object>()),
  useConfirm: () => confirm,
}));

import InvoicesTab from "./InvoicesTab";
import { DashContext, type DashActions } from "../shell/DashContext";

/** Opens a CustomSelect by its visible label and picks an option. */
async function pick(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(screen.getByRole("option", { name: option }));
}

const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

const oneOff = {
  $id: "inv1",
  $createdAt: "2026-09-01T10:00:00Z",
  invoiceNumber: "INV-2026-0042",
  clientName: "Ama Owusu",
  clientEmail: "ama@example.com",
  currency: "GHS",
  subtotal: 500,
  tax: 0,
  total: 500,
  status: "sent",
  dueDate: daysFromNow(10),
  notes: "Thanks for the work",
  items: JSON.stringify([
    { description: "Landing page", quantity: 1, unitPrice: 300 },
    { description: "Hosting setup", quantity: 2, unitPrice: 100 },
  ]),
};

const stage = (over = {}) => ({
  stageId: "deposit",
  invoiceNumber: "Q-2026-0001-INV-1",
  label: "Deposit",
  percent: 60,
  amountMinor: 120,
  state: "paid",
  issuedAt: "2026-10-10T19:01:48Z",
  dueBy: null,
  overdue: false,
  paidAt: "2026-10-11T19:01:48Z",
  ...over,
});

const quote = (invoices: unknown[]) => ({
  id: "q1",
  quoteNumber: "Q-2026-0001",
  title: "Web Application",
  clientName: "Illona",
  clientEmail: "illona@example.com",
  status: "accepted",
  currency: "GHS",
  totalMinor: 200,
  paidMinor: 120,
  complete: false,
  nextDue: null,
  sentAt: null,
  viewedAt: null,
  updatedAt: null,
  invoices,
});

let quotes = [quote([stage()])];

// The list call and the archive calls share the quoteAdmin mock.
function routeQuoteAdmin(archive: () => Promise<unknown>) {
  quoteAdmin.mockImplementation(async (action: string) =>
    action === "list" ? { quotes } : archive(),
  );
}

const list = () => screen.getByRole("list", { name: "Invoices" });
const pill = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Show invoices" })).getByRole("button", { name });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Opens an invoice's drawer from its row, and returns the drawer. */
const openInvoice = async (number: string) => {
  await userEvent.click(
    within(list()).getByRole("button", { name: new RegExp(`^${esc(number)},`) }),
  );
  return screen.getByRole("dialog", { name: number });
};
/** The drawer's buttons, by name. */
const buttons = (drawer: HTMLElement) =>
  within(drawer)
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())
    .filter(Boolean);

let dash: DashActions;
async function renderTab(props: { onOpenQuote?: (id: string) => void } = {}) {
  dash = { toast: { success: vi.fn(), error: vi.fn() }, refreshWaiting: vi.fn() };
  render(
    <DashContext.Provider value={dash}>
      <InvoicesTab theme="light" {...props} />
    </DashContext.Provider>,
  );
  await screen.findByRole("list", { name: "Invoices" });
}

beforeEach(() => {
  quotes = [quote([stage()])];
  getInvoices.mockReset();
  getInvoices.mockResolvedValue([oneOff]);
  updateInvoice.mockReset();
  updateInvoice.mockResolvedValue({});
  createPayment.mockReset();
  createPayment.mockResolvedValue({});
  getPaymentsForInvoice.mockReset();
  getPaymentsForInvoice.mockResolvedValue([]);
  quoteAdmin.mockReset();
  routeQuoteAdmin(async () => ({}));
  confirm.mockReset();
  confirm.mockResolvedValue(true);
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
});

describe("InvoicesTab", () => {
  it("lists quote stage invoices alongside one-off invoices, in one money format", async () => {
    await renderTab();
    const l = within(list());
    expect(l.getByText("Q-2026-0001-INV-1")).toBeInTheDocument();
    expect(l.getByText("INV-2026-0042")).toBeInTheDocument();
    expect(l.getByText("Q-2026-0001 · Deposit")).toBeInTheDocument();
    expect(l.getByText("One-off · 2 items")).toBeInTheDocument();
    expect(l.getByText("GHS 500.00")).toBeInTheDocument();
    expect(l.getByText("GHS 1.20")).toBeInTheDocument();
    expect(l.queryByText(/₵/)).toBeNull();
  });

  it("filters by source and by search", async () => {
    await renderTab();
    await pick(/^Source /, "Quote stages");
    expect(within(list()).queryByText("INV-2026-0042")).toBeNull();
    expect(within(list()).getByText("Q-2026-0001-INV-1")).toBeInTheDocument();

    await pick(/^Source /, "All sources");
    await userEvent.type(screen.getByRole("searchbox", { name: /search invoices/i }), "ama@");
    expect(within(list()).getByText("INV-2026-0042")).toBeInTheDocument();
    expect(within(list()).queryByText("Q-2026-0001-INV-1")).toBeNull();
  });

  it("finds a quote stage invoice by its quote number", async () => {
    await renderTab();
    await userEvent.type(
      screen.getByRole("searchbox", { name: /search invoices/i }),
      "Q-2026-0001",
    );
    expect(await within(list()).findByText("Q-2026-0001-INV-1")).toBeInTheDocument();
    expect(within(list()).queryByText("INV-2026-0042")).toBeNull();
    // Let the last keystroke's updates settle before the next test renders.
    expect(await screen.findByRole("searchbox", { name: /search invoices/i })).toHaveValue(
      "Q-2026-0001",
    );
  });

  it("sorts by a column name, and again the other way round", async () => {
    getInvoices.mockResolvedValue([
      oneOff,
      { ...oneOff, $id: "inv2", invoiceNumber: "INV-2", total: 40 },
    ]);
    await renderTab();
    const numbers = () =>
      within(list())
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".cw-name")?.textContent);
    const byAmount = screen.getByRole("button", { name: /^Amount, sort$/ });
    await userEvent.click(byAmount);
    expect(numbers()).toEqual(["INV-2026-0042", "INV-2", "Q-2026-0001-INV-1"]);
    expect(screen.getByText("Sorted by amount, highest first.")).toBeInTheDocument();
    await userEvent.click(byAmount);
    expect(numbers()).toEqual(["Q-2026-0001-INV-1", "INV-2", "INV-2026-0042"]);
    expect(byAmount).toHaveAccessibleName("Amount, sorted lowest first");
  });

  it("sorts from the Sort by dropdown and its order button, for phones", async () => {
    getInvoices.mockResolvedValue([
      oneOff,
      { ...oneOff, $id: "inv2", invoiceNumber: "INV-2", total: 40 },
    ]);
    await renderTab();
    const numbers = () =>
      within(list())
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".cw-name")?.textContent);
    await pick(/Sort by/, "Sort: Amount");
    expect(numbers()).toEqual(["INV-2026-0042", "INV-2", "Q-2026-0001-INV-1"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Order: highest first. Change to lowest first" }),
    );
    expect(numbers()).toEqual(["Q-2026-0001-INV-1", "INV-2", "INV-2026-0042"]);
    expect(screen.getByText(/Sorted by amount, lowest first\./)).toBeInTheDocument();
  });

  it("keeps saying how the list is sorted when a search empties it", async () => {
    await renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Amount, sort$/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search invoices" }), "zzz");
    expect(screen.getByText(/Sorted by amount, highest first\./)).toBeInTheDocument();
  });

  it("shows an alert and keeps quote invoices when one-off invoices fail to load", async () => {
    getInvoices.mockImplementation(async () => {
      throw new Error("Network down");
    });
    await renderTab();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "One-off invoices couldn't load: Network down",
    );
    expect(within(list()).getByText("Q-2026-0001-INV-1")).toBeInTheDocument();
  });

  it("offers Open quote and Copy on a quote stage invoice, and opens the quote", async () => {
    const onOpenQuote = vi.fn();
    await renderTab({ onOpenQuote });
    const drawer = await openInvoice("Q-2026-0001-INV-1");
    expect(within(drawer).getByText(/Managed from its quote/)).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: /mark as paid/i })).toBeNull();
    await userEvent.click(within(drawer).getByRole("button", { name: /Open quote/ }));
    expect(onOpenQuote).toHaveBeenCalledWith("q1");
  });

  it("offers mark as paid, pay page, copy, reset access and archive on an unpaid one-off invoice", async () => {
    await renderTab();
    const drawer = await openInvoice("INV-2026-0042");
    const names = buttons(drawer);
    for (const n of [
      "Mark as paid",
      "View pay page",
      "Copy invoice number",
      "Reset access",
      "Archive",
    ])
      expect(names).toContain(n);
    expect(names).not.toContain("Restore");
  });

  it("copies the invoice number and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await renderTab();
    const drawer = await openInvoice("INV-2026-0042");
    await userEvent.click(within(drawer).getByRole("button", { name: /Copy invoice number/ }));
    expect(writeText).toHaveBeenCalledWith("INV-2026-0042");
    expect(dash.toast.success).toHaveBeenCalledWith("Copied INV-2026-0042.");
  });

  describe("View pay page", () => {
    const signed = "/pay/INV-2026-0042?s=signature";
    // The dashboard opens the admin preview: no code is sent, nothing can be paid.
    const preview = `${signed}&preview=admin`;
    const fakeTab = () => ({ opener: {}, location: { href: "" }, close: vi.fn() });
    const clickViewPayPage = async () => {
      await renderTab();
      const drawer = await openInvoice("INV-2026-0042");
      await userEvent.click(within(drawer).getByRole("button", { name: /View pay page/ }));
      return drawer;
    };

    it("opens a tab in the click and sends it to the preview of the signed link", async () => {
      routeQuoteAdmin(async () => ({ link: signed }));
      const tab = fakeTab();
      const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as typeof window);
      await clickViewPayPage();
      await waitFor(() => expect(tab.location.href).toBe(`${window.location.origin}${preview}`));
      expect(quoteAdmin).toHaveBeenCalledWith("invoicePayLink", { id: "inv1" });
      expect(open).toHaveBeenCalledTimes(1);
      expect(tab.opener).toBeNull();
      open.mockRestore();
    });

    it("shows the preview to open, and the client's link to copy, when the browser blocked the tab", async () => {
      routeQuoteAdmin(async () => ({ link: signed }));
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      const drawer = await clickViewPayPage();
      const absolute = `${window.location.origin}${signed}`;
      const name = "Open the pay page for INV-2026-0042";
      const link = await within(drawer).findByRole("link", { name });
      expect(link).toHaveAttribute("href", `${window.location.origin}${preview}`);
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await waitFor(() => expect(link).toHaveFocus());
      expect(link).toHaveAccessibleDescription("Your browser blocked the new tab.");
      expect(open).toHaveBeenCalledTimes(1);
      // The copy is the client's link: a preview link would only ask for the dashboard.
      await userEvent.click(within(drawer).getByRole("button", { name: /Copy link/ }));
      expect(writeText).toHaveBeenCalledWith(absolute);
      expect(dash.toast.success).toHaveBeenCalledWith("Copied the pay link.");
      await userEvent.click(within(drawer).getByRole("button", { name: "Dismiss pay link" }));
      expect(within(drawer).queryByRole("link", { name })).not.toBeInTheDocument();
      open.mockRestore();
    });

    it("closes the tab and shows the error when the link can't be signed", async () => {
      routeQuoteAdmin(async () => {
        throw new Error("Pay links need RECEIPT_SIGNING_SECRET to be set.");
      });
      const tab = fakeTab();
      const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as typeof window);
      const drawer = await clickViewPayPage();
      expect(await within(drawer).findByRole("alert")).toHaveTextContent(/RECEIPT_SIGNING_SECRET/);
      expect(tab.close).toHaveBeenCalled();
      expect(tab.location.href).toBe("");
      open.mockRestore();
    });
  });

  describe("Reset access", () => {
    const reset = async () => {
      await renderTab();
      const drawer = await openInvoice("INV-2026-0042");
      await userEvent.click(within(drawer).getByRole("button", { name: /Reset access/ }));
      return drawer;
    };

    it("says what it does, then resets and says so", async () => {
      routeQuoteAdmin(async () => ({ ok: true }));
      await reset();
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Reset access to INV-2026-0042?",
          description:
            "Signs every browser out of this invoice. The link stays the same; opening it again needs a code sent to ama@example.com.",
          confirmLabel: "Reset access",
        }),
      );
      await waitFor(() =>
        expect(quoteAdmin).toHaveBeenCalledWith("resetInvoiceAccess", { id: "inv1" }),
      );
      await waitFor(() =>
        expect(dash.toast.success).toHaveBeenCalledWith("Reset access to INV-2026-0042."),
      );
    });

    it("does nothing when the confirmation is cancelled", async () => {
      confirm.mockResolvedValue(false);
      await reset();
      await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
      expect(quoteAdmin).not.toHaveBeenCalledWith("resetInvoiceAccess", expect.anything());
    });

    it("shows the server's message when the reset fails", async () => {
      routeQuoteAdmin(async () => {
        throw new Error("Something went wrong on our side. Please try again.");
      });
      const drawer = await reset();
      expect(await within(drawer).findByRole("alert")).toHaveTextContent(/went wrong on our side/);
    });

    it("is offered on archived invoices too", async () => {
      getInvoices.mockResolvedValue([{ ...oneOff, archivedAt: "2026-10-11T00:00:00Z" }]);
      await renderTab();
      await userEvent.click(pill(/^Archived\s*1$/));
      const drawer = await openInvoice("INV-2026-0042");
      expect(buttons(drawer)).toContain("Reset access");
    });
  });

  describe("Mark as paid", () => {
    const startMarkPaid = async () => {
      await renderTab();
      const drawer = await openInvoice("INV-2026-0042");
      await userEvent.click(within(drawer).getByRole("button", { name: /Mark as paid/ }));
      return drawer;
    };
    const form = () => screen.findByRole("form", { name: "Mark INV-2026-0042 as paid" });

    it("asks how it was paid, then marks it paid, records the payment and says so", async () => {
      await startMarkPaid();
      const f = await form();
      expect(f).toHaveTextContent(
        "Records a payment of GHS 500.00. The invoice status is updated and a payment confirmation email goes to ama@example.com.",
      );
      await userEvent.click(within(f).getByRole("combobox", { name: /How was this paid/ }));
      await userEvent.click(screen.getByRole("option", { name: "Mobile Money" }));
      await userEvent.click(within(f).getByRole("button", { name: /Mark as paid/ }));
      await waitFor(() => expect(updateInvoice).toHaveBeenCalledWith("inv1", { status: "paid" }));
      await waitFor(() =>
        expect(createPayment).toHaveBeenCalledWith(
          expect.objectContaining({ invoiceNumber: "INV-2026-0042", method: "momo", amount: 500 }),
        ),
      );
      await waitFor(() => expect(pill(/^Paid\s*2$/)).toBeInTheDocument());
      expect(dash.toast.success).toHaveBeenCalledWith("Marked INV-2026-0042 paid.");
      expect(screen.queryByRole("form", { name: "Mark INV-2026-0042 as paid" })).toBeNull();
      // Its button is gone: focus lands on the summary, and the drawer says it's done.
      const drawer = screen.getByRole("dialog", { name: "INV-2026-0042" });
      await waitFor(() => expect(drawer.querySelector(".il-sum")).toHaveFocus());
      expect(within(drawer).getByText("Marked INV-2026-0042 paid.")).toBeInTheDocument();
    });

    it("records only the balance when part of the invoice is already paid", async () => {
      getPaymentsForInvoice.mockResolvedValue([
        { invoiceNumber: "INV-2026-0042", amount: 200, currency: "GHS", status: "success" },
        { invoiceNumber: "INV-2026-0042", amount: 300, currency: "GHS", status: "failed" },
      ]);
      await startMarkPaid();
      const f = await form();
      expect(getPaymentsForInvoice).toHaveBeenCalledWith("INV-2026-0042");
      expect(f).toHaveTextContent(
        /Records the balance of GHS 300.00 \(GHS 200.00 is already recorded\)/,
      );
      await userEvent.click(within(f).getByRole("button", { name: /Mark as paid/ }));
      await waitFor(() => expect(createPayment).toHaveBeenCalledTimes(1));
      expect(createPayment).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceNumber: "INV-2026-0042", amount: 300, method: "bank" }),
      );
    });

    it("marks a fully recorded invoice paid without adding a payment", async () => {
      getPaymentsForInvoice.mockResolvedValue([
        { invoiceNumber: "INV-2026-0042", amount: 500, currency: "GHS", status: "success" },
      ]);
      await startMarkPaid();
      const f = await form();
      expect(f).toHaveTextContent(/already recorded, so no new payment/);
      expect(within(f).queryByRole("combobox")).toBeNull();
      await userEvent.click(within(f).getByRole("button", { name: /Mark as paid/ }));
      await waitFor(() => expect(updateInvoice).toHaveBeenCalledWith("inv1", { status: "paid" }));
      expect(createPayment).not.toHaveBeenCalled();
    });

    it("changes nothing when the recorded payments can't be read", async () => {
      getPaymentsForInvoice.mockImplementation(async () => {
        throw new Error("Network down");
      });
      const drawer = await startMarkPaid();
      expect(await within(drawer).findByRole("alert")).toHaveTextContent(
        /Couldn't check the payments already recorded/,
      );
      expect(screen.queryByRole("form", { name: "Mark INV-2026-0042 as paid" })).toBeNull();
      expect(updateInvoice).not.toHaveBeenCalled();
    });

    it("closes on Cancel and gives focus back to the Mark as paid button", async () => {
      const drawer = await startMarkPaid();
      const f = await form();
      await userEvent.click(within(f).getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("form", { name: "Mark INV-2026-0042 as paid" })).toBeNull();
      await waitFor(() =>
        expect(within(drawer).getByRole("button", { name: /Mark as paid/ })).toHaveFocus(),
      );
      expect(updateInvoice).not.toHaveBeenCalled();
    });
  });

  it("still shows one-off invoices when quote invoices fail to load", async () => {
    quoteAdmin.mockImplementation(async () => {
      throw new Error("Sign in again.");
    });
    await renderTab();
    expect(within(list()).getByText("INV-2026-0042")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/quote invoices couldn't load/i);
  });

  it("shows the totals and filters when only quote invoices exist", async () => {
    getInvoices.mockResolvedValue([]);
    await renderTab();
    expect(screen.getByRole("group", { name: "Invoiced" })).toBeInTheDocument();
    expect(pill(/^All\s*1$/)).toBeInTheDocument();
  });

  it("counts statuses in the filter pills and splits due from overdue", async () => {
    quotes = [
      quote([
        stage(),
        stage({
          stageId: "balance",
          invoiceNumber: "Q-2026-0001-INV-2",
          label: "Balance",
          percent: 40,
          amountMinor: 80,
          state: "due",
          dueBy: daysFromNow(-2),
          overdue: true,
          paidAt: null,
        }),
      ]),
    ];
    getInvoices.mockResolvedValue([
      oneOff,
      { ...oneOff, $id: "inv2", invoiceNumber: "INV-2", dueDate: daysFromNow(-3) },
      { ...oneOff, $id: "inv3", invoiceNumber: "INV-3", status: "draft" },
    ]);
    await renderTab();
    expect(pill(/^All\s*5$/)).toBeInTheDocument();
    expect(pill(/^Draft\s*1$/)).toBeInTheDocument();
    expect(pill(/^Due\s*1$/)).toBeInTheDocument();
    expect(pill(/^Overdue\s*2$/)).toBeInTheDocument();
    expect(pill(/^Paid\s*1$/)).toBeInTheDocument();
    expect(screen.getByText("5 invoices, 2 overdue")).toBeInTheDocument();

    await userEvent.click(pill(/^Overdue/));
    expect(within(list()).getByText("INV-2")).toBeInTheDocument();
    expect(within(list()).getByText("Q-2026-0001-INV-2")).toBeInTheDocument();
    expect(within(list()).queryByText("INV-2026-0042")).toBeNull();
    expect(screen.getByText("5 invoices, 2 overdue. 2 shown")).toBeInTheDocument();
  });

  it("totals the cards per currency and counts overdue invoices", async () => {
    getInvoices.mockResolvedValue([
      oneOff,
      { ...oneOff, $id: "inv2", invoiceNumber: "INV-2", currency: "USD", total: 40 },
      { ...oneOff, $id: "inv3", invoiceNumber: "INV-3", total: 25, dueDate: daysFromNow(-1) },
      { ...oneOff, $id: "inv4", invoiceNumber: "INV-4", status: "draft", total: 999 },
    ]);
    await renderTab();
    const outstanding = within(screen.getByRole("group", { name: "Outstanding" }));
    expect(outstanding.getByText("3 invoices")).toBeInTheDocument();
    expect(outstanding.getByText("GHS 525.00")).toBeInTheDocument();
    expect(outstanding.getByText("USD 40.00")).toBeInTheDocument();
    const overdue = within(screen.getByRole("group", { name: "Overdue" }));
    expect(overdue.getByText("1 invoice")).toBeInTheDocument();
    expect(overdue.getByText("GHS 25.00")).toBeInTheDocument();
    // Paid: only the quote deposit. Drafts count nowhere.
    expect(
      within(screen.getByRole("group", { name: "Paid" })).getByText("GHS 1.20"),
    ).toBeInTheDocument();
    const invoiced = within(screen.getByRole("group", { name: "Invoiced" }));
    expect(invoiced.getByText("GHS 526.20")).toBeInTheDocument();
    expect(invoiced.queryByText("GHS 999.00")).toBeNull();
  });

  it("shows line items, totals and notes for a one-off invoice", async () => {
    await renderTab();
    const drawer = within(await openInvoice("INV-2026-0042"));
    const items = drawer.getByRole("table", { name: "Line items for INV-2026-0042" });
    expect(within(items).getByText("Landing page")).toBeInTheDocument();
    expect(within(items).getByText("Hosting setup")).toBeInTheDocument();
    expect(within(items).getByText("GHS 200.00")).toBeInTheDocument(); // 2 x 100
    expect(drawer.getByText("Thanks for the work")).toBeInTheDocument();
    expect(drawer.getByRole("link", { name: "ama@example.com" })).toHaveAttribute(
      "href",
      "mailto:ama@example.com",
    );
  });

  it("shows stage facts for a quote stage invoice", async () => {
    await renderTab();
    const drawer = await openInvoice("Q-2026-0001-INV-1");
    const details = within(drawer).getByRole("group", { name: "Details for Q-2026-0001-INV-1" });
    expect(within(details).getByText("Deposit (60%)")).toBeInTheDocument();
    expect(within(details).getByText("Q-2026-0001 · Web Application")).toBeInTheDocument();
  });

  it("archives a one-off invoice after confirming and moves it to Archived", async () => {
    routeQuoteAdmin(async () => ({ invoice: { id: "inv1", archivedAt: "2026-10-12T12:00:00Z" } }));
    await renderTab();
    const drawer = await openInvoice("INV-2026-0042");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    expect(confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(quoteAdmin).toHaveBeenCalledWith("archiveInvoice", { id: "inv1" }));
    await waitFor(() => expect(within(list()).queryByText("INV-2026-0042")).toBeNull());
    expect(pill(/^Archived\s*1$/)).toBeInTheDocument();
    expect(dash.toast.success).toHaveBeenCalledWith("Archived INV-2026-0042.");
    // The drawer stays on the invoice, now offering Restore, which takes focus.
    const restore = within(drawer).getByRole("button", { name: /Restore/ });
    await waitFor(() => expect(restore).toHaveFocus());
    expect(drawer).toHaveTextContent("Restore it to mark it paid.");
  });

  it("lists archived invoices under Archived and restores them, without Mark as paid", async () => {
    getInvoices.mockResolvedValue([{ ...oneOff, archivedAt: "2026-10-11T00:00:00Z" }]);
    routeQuoteAdmin(async () => ({ invoice: { id: "inv1", archivedAt: null } }));
    await renderTab();
    expect(within(list()).queryByText("INV-2026-0042")).toBeNull();
    await userEvent.click(pill(/^Archived\s*1$/));
    expect(within(list()).getByText("INV-2026-0042")).toBeInTheDocument();
    const drawer = await openInvoice("INV-2026-0042");
    expect(buttons(drawer)).not.toContain("Mark as paid");
    await userEvent.click(within(drawer).getByRole("button", { name: /Restore/ }));
    await waitFor(() => expect(quoteAdmin).toHaveBeenCalledWith("restoreInvoice", { id: "inv1" }));
    await waitFor(() => expect(pill(/^Archived\s*0$/)).toBeInTheDocument());
    // Mark as paid is back, and focus moves to it.
    await waitFor(() =>
      expect(within(drawer).getByRole("button", { name: /Mark as paid/ })).toHaveFocus(),
    );
  });

  it("does not archive when the confirmation is cancelled", async () => {
    confirm.mockResolvedValue(false);
    await renderTab();
    const drawer = await openInvoice("INV-2026-0042");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(quoteAdmin).not.toHaveBeenCalledWith("archiveInvoice", expect.anything());
  });

  it("shows the server's message when an archive is refused", async () => {
    routeQuoteAdmin(async () => {
      throw new Error("This invoice has a payment recorded against it, so it can't be archived.");
    });
    await renderTab();
    const drawer = await openInvoice("INV-2026-0042");
    await userEvent.click(within(drawer).getByRole("button", { name: /Archive/ }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent(
      /payment recorded against it/i,
    );
  });

  it("offers no archive or mark as paid on a paid one-off invoice", async () => {
    getInvoices.mockResolvedValue([{ ...oneOff, status: "paid" }]);
    await renderTab();
    const names = buttons(await openInvoice("INV-2026-0042"));
    expect(names).toContain("View pay page");
    expect(names).toContain("Copy invoice number");
    expect(names).toContain("Reset access");
    expect(names).not.toContain("Mark as paid");
    expect(names).not.toContain("Archive");
  });

  it("counts a paid invoice with a stray archivedAt as paid, not archived", async () => {
    getInvoices.mockResolvedValue([
      { ...oneOff, status: "paid", archivedAt: "2026-10-11T00:00:00Z" },
    ]);
    await renderTab();
    expect(pill(/^Archived\s*0$/)).toBeInTheDocument();
    expect(pill(/^Paid\s*2$/)).toBeInTheDocument();
  });

  it("pages at 15 rows and goes back to page 1 when the filter changes", async () => {
    getInvoices.mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => ({
        ...oneOff,
        $id: `inv${i}`,
        invoiceNumber: `INV-${String(i).padStart(2, "0")}`,
        $createdAt: daysFromNow(-i),
      })),
    );
    await renderTab();
    expect(screen.getByText(/showing/i)).toHaveTextContent("Showing 1-15 of 21");
    await userEvent.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByText(/showing/i)).toHaveTextContent("Showing 16-21 of 21");
    await userEvent.click(pill(/^Due/));
    expect(screen.getByText(/showing/i)).toHaveTextContent("Showing 1-15 of 20");
  });
});
