import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bill, FinanceData, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const saveBill = vi.fn();
const deleteBill = vi.fn();
const addTxn = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    saveBill: (b: unknown, v: unknown) => saveBill(b, v),
    deleteBill: (id: unknown, v: unknown) => deleteBill(id, v),
    addTxn: (t: unknown, v: unknown) => addTxn(t, v),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const bill = (name: string, fields: Partial<Bill> = {}): Bill => ({
  ...stamp,
  id: name.toLowerCase(),
  kind: "bill",
  name,
  type: "fixed",
  amountMinor: 25000,
  dueDay: 5,
  category: name,
  archived: false,
  ...fields,
});
const paid = (category: string, date: string, amountMinor: number): Txn => ({
  ...stamp,
  id: `t-${category}-${date}`,
  kind: "txn",
  type: "expense",
  date,
  amountMinor,
  fundId: "",
  toFundId: "",
  category,
  note: "",
});

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [],
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  bills: [],
  ...fields,
});

async function openBills() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Setup" }));
}

describe("BillsView", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T10:00:00Z") });
    list.mockReset().mockResolvedValue(ledger());
    saveBill.mockReset().mockResolvedValue({ bill: {} });
    deleteBill.mockReset().mockResolvedValue({ deleted: "x" });
    addTxn.mockReset().mockResolvedValue({ txn: {} });
  });

  afterEach(() => vi.useRealTimers());

  it("says what bills are for when there are none", async () => {
    await openBills();
    expect(await screen.findByText(/No bills yet/)).toBeInTheDocument();
  });

  it("shows each bill's state this month and the month's totals", async () => {
    list.mockResolvedValue(
      ledger({
        bills: [
          bill("Internet"),
          bill("Water", { dueDay: 20, amountMinor: 8000 }),
          bill("ECG", { type: "prepaid", dueDay: 0, amountMinor: 30000, category: "Power" }),
        ],
        txns: [paid("Internet", "2026-12-04", 25000), paid("Power", "2026-12-02", 12000)],
      }),
    );
    await openBills();
    const items = await screen.findAllByRole("listitem");
    expect(within(items[0]).getByText("Internet")).toBeInTheDocument();
    expect(within(items[0]).getByText("Paid")).toBeInTheDocument();
    expect(within(items[1]).getByText("Due 20 Dec")).toBeInTheDocument();
    expect(within(items[2]).getByText("GH₵ 120.00 of GH₵ 300.00 used")).toBeInTheDocument();
    expect(screen.getByText("GH₵ 630.00")).toBeInTheDocument();
    expect(screen.getByText("GH₵ 370.00")).toBeInTheDocument();
    expect(screen.getByText("GH₵ 260.00")).toBeInTheDocument();
  });

  it("says when a bill is due within the next few days", async () => {
    // Today is 9 Dec.
    list.mockResolvedValue(
      ledger({
        bills: [
          bill("Internet", { dueDay: 9 }),
          bill("Water", { dueDay: 10 }),
          bill("Gym", { dueDay: 12 }),
        ],
      }),
    );
    await openBills();
    await screen.findAllByRole("listitem");
    const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
    expect(within(row("Internet")).getByText("Due today")).toBeInTheDocument();
    expect(within(row("Water")).getByText("Due tomorrow (10 Dec)")).toBeInTheDocument();
    expect(within(row("Gym")).getByText("Due in 3 days (12 Dec)")).toBeInTheDocument();
  });

  it("adds a prepaid bill without a due day", async () => {
    await openBills();
    await userEvent.click(await screen.findByRole("button", { name: "Add a bill" }));
    const form = screen.getByRole("dialog", { name: "Add a bill" });
    await userEvent.type(within(form).getByLabelText(/^Name/), "ECG prepaid");
    expect(within(form).getByLabelText(/^Due day/)).toBeInTheDocument();
    await userEvent.click(within(form).getByRole("combobox", { name: /Kind/ }));
    await userEvent.click(screen.getByRole("option", { name: /Prepaid top-ups/ }));
    expect(within(form).queryByLabelText(/^Due day/)).toBeNull();
    await userEvent.type(within(form).getByLabelText(/^Monthly limit/), "300");
    // Not in the list: Other, then name it.
    await userEvent.click(within(form).getByRole("combobox", { name: /Spending category/ }));
    await userEvent.click(screen.getByRole("option", { name: "Other" }));
    await userEvent.type(within(form).getByLabelText(/^Name the category/), "Power");
    await userEvent.click(within(form).getByRole("button", { name: "Save bill" }));
    expect(saveBill).toHaveBeenCalledWith(
      {
        id: undefined,
        name: "ECG prepaid",
        type: "prepaid",
        amountMinor: 30000,
        dueDay: 0,
        category: "Power",
        archived: false,
        expectedUpdatedAt: undefined,
      },
      '"v1"',
    );
  });

  it("picks the spending category from a list, or files it under the bill's name", async () => {
    await openBills();
    await userEvent.click(await screen.findByRole("button", { name: "Add a bill" }));
    const form = screen.getByRole("dialog", { name: "Add a bill" });
    await userEvent.type(within(form).getByLabelText(/^Name/), "Gas");
    await userEvent.type(within(form).getByLabelText(/^Amount a month/), "290");
    await userEvent.type(within(form).getByLabelText(/^Due day/), "30");
    const category = within(form).getByRole("combobox", { name: /Spending category/ });
    expect(category).toHaveTextContent("Same as the name (Gas)");
    await userEvent.click(category);
    await userEvent.click(screen.getByRole("option", { name: "Utilities" }));
    await userEvent.click(within(form).getByRole("button", { name: "Save bill" }));
    expect(saveBill).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Gas", category: "Utilities", dueDay: 30 }),
      '"v1"',
    );
  });

  it("asks for a real due day on a fixed bill", async () => {
    await openBills();
    await userEvent.click(await screen.findByRole("button", { name: "Add a bill" }));
    const form = screen.getByRole("dialog", { name: "Add a bill" });
    await userEvent.type(within(form).getByLabelText(/^Name/), "Internet");
    await userEvent.type(within(form).getByLabelText(/^Amount a month/), "250");
    await userEvent.type(within(form).getByLabelText(/^Due day/), "40");
    await userEvent.click(within(form).getByRole("button", { name: "Save bill" }));
    expect(
      within(form).getByText("The due day is a day of the month, 1 to 31."),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText(/^Due day/)).toHaveFocus();
    expect(saveBill).not.toHaveBeenCalled();
  });

  it("records a payment as spending in the bill's category, for what is still due", async () => {
    list.mockResolvedValue(
      ledger({
        bills: [bill("Internet")],
        txns: [paid("Internet", "2026-12-02", 10000)],
      }),
    );
    await openBills();
    await userEvent.click(
      await screen.findByRole("button", { name: "Record a payment for Internet" }),
    );
    const form = screen.getByRole("dialog", { name: "Record a payment for Internet" });
    expect(within(form).getByLabelText(/^Paid/)).toHaveValue("150");
    await userEvent.click(within(form).getByRole("button", { name: "Record payment" }));
    expect(addTxn).toHaveBeenCalledWith(
      {
        type: "expense",
        date: "2026-12-09",
        amountMinor: 15000,
        fundId: "",
        toFundId: "",
        category: "Internet",
        note: "Internet",
      },
      '"v1"',
    );
  });
  describe("bill drawers", () => {
    const drawerClosed = (name: string) =>
      waitFor(() => expect(screen.queryByRole("dialog", { name })).not.toBeInTheDocument());

    it("adds a bill in a side drawer and gives focus back to Add a bill", async () => {
      await openBills();
      await userEvent.click(await screen.findByRole("button", { name: "Add a bill" }));
      const drawer = screen.getByRole("dialog", { name: "Add a bill" });
      expect(within(drawer).getByLabelText(/^Name/)).toHaveFocus();
      await userEvent.type(within(drawer).getByLabelText(/^Name/), "Internet");
      await userEvent.type(within(drawer).getByLabelText(/^Amount a month/), "250");
      await userEvent.type(within(drawer).getByLabelText(/^Due day/), "5");
      await userEvent.click(within(drawer).getByRole("button", { name: "Save bill" }));
      await waitFor(() => expect(saveBill).toHaveBeenCalled());
      await drawerClosed("Add a bill");
      await waitFor(() => expect(screen.getByRole("button", { name: "Add a bill" })).toHaveFocus());
    });

    it("edits a bill in a drawer with its saved values, and Cancel gives focus back to Edit", async () => {
      list.mockResolvedValue(ledger({ bills: [bill("Internet")] }));
      await openBills();
      await userEvent.click(await screen.findByRole("button", { name: "Edit Internet" }));
      const drawer = screen.getByRole("dialog", { name: "Edit Internet" });
      expect(within(drawer).getByLabelText(/^Name/)).toHaveValue("Internet");
      expect(within(drawer).getByLabelText(/^Amount a month/)).toHaveValue("250");
      // The bill stays in its list behind the drawer.
      expect(drawer.contains(screen.getByText("GH₵ 250.00 a month"))).toBe(false);
      await userEvent.click(within(drawer).getByRole("button", { name: "Cancel" }));
      await drawerClosed("Edit Internet");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Edit Internet" })).toHaveFocus(),
      );
      expect(saveBill).not.toHaveBeenCalled();
    });

    it("records a payment in a drawer that shows what is due, then closes", async () => {
      list.mockResolvedValue(ledger({ bills: [bill("Internet", { dueDay: 20 })] }));
      await openBills();
      await userEvent.click(
        await screen.findByRole("button", { name: "Record a payment for Internet" }),
      );
      const drawer = screen.getByRole("dialog", { name: "Record a payment for Internet" });
      expect(within(drawer).getByText("Due 20 Dec")).toBeInTheDocument();
      await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));
      await waitFor(() => expect(addTxn).toHaveBeenCalled());
      await drawerClosed("Record a payment for Internet");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Record a payment for Internet" })).toHaveFocus(),
      );
    });

    it.each(["Add a bill", "Edit Internet", "Record a payment for Internet"])(
      "gives focus back to %s after a Safari click that focused nothing",
      async (name) => {
        list.mockResolvedValue(ledger({ bills: [bill("Internet")] }));
        await openBills();
        const opener = await screen.findByRole("button", { name });
        // Safari doesn't focus a button on a mouse click.
        (document.activeElement as HTMLElement | null)?.blur();
        opener.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await screen.findByRole("dialog");
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(opener).toHaveFocus());
      },
    );

    it("keeps a refused save's message beside the pinned Save", async () => {
      saveBill.mockRejectedValueOnce(new Error("That bill was changed elsewhere."));
      list.mockResolvedValue(ledger({ bills: [bill("Internet")] }));
      await openBills();
      await userEvent.click(await screen.findByRole("button", { name: "Edit Internet" }));
      const drawer = screen.getByRole("dialog", { name: "Edit Internet" });
      await userEvent.click(within(drawer).getByRole("button", { name: "Save bill" }));
      const alert = await within(drawer).findByRole("alert");
      expect(alert).toHaveTextContent("That bill was changed elsewhere.");
      const row = within(drawer).getByRole("button", { name: "Save bill" }).parentElement!;
      expect(row).toHaveClass("fin-drawer-actions");
      expect(row).toContainElement(alert);
    });
  });
});
