import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";

const list = vi.fn();
const addTxn = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    addTxn: (t: unknown) => addTxn(t),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const fund = (id: string, name: string, group: Fund["group"], targetMinor = 0): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name,
  group,
  targetMinor,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
});
const txn = (id: string, type: Txn["type"], amountMinor: number, fundId = ""): Txn => ({
  ...stamp,
  id,
  kind: "txn",
  type,
  date: "2026-12-01",
  amountMinor,
  fundId,
  toFundId: "",
  category: "",
  note: "",
});

// Cash on hand GH₵ 2,000; Laptop holds 1,900 of 6,000; Emergency 5,000.
const data: FinanceData = {
  funds: [fund("laptop", "Laptop", "goal", 600000), fund("em", "Emergency", "emergency")],
  txns: [
    txn("i", "income", 890000),
    txn("d1", "deposit", 190000, "laptop"),
    txn("d2", "deposit", 500000, "em"),
  ],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
};

async function openPots() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
}

describe("moving money between pots", () => {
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
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T10:00:00") });
    list.mockReset().mockResolvedValue(data);
    addTxn.mockReset().mockResolvedValue({ txn: {} });
  });
  afterEach(() => vi.useRealTimers());

  it("adds from cash on hand, filled in by a quick amount, and shows the pot after it", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    expect(within(form).getByRole("combobox", { name: /^From/ })).toHaveAccessibleName(
      /Cash on hand · GH₵ 2,000.00/,
    );
    await userEvent.click(within(form).getByRole("button", { name: "Fill it · GH₵ 4,100" }));
    expect(within(form).getByLabelText(/Amount/)).toHaveValue("4100");
    expect(within(form).getByText("GH₵ 6,000")).toBeInTheDocument();
    await userEvent.click(within(form).getByRole("button", { name: "Add GH₵ 4,100" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "deposit",
          fundId: "laptop",
          toFundId: "",
          amountMinor: 410000,
          date: "2026-12-14",
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status")).toHaveTextContent("Added GH₵ 4,100.00 to Laptop");
  });

  it("adds from another pot as a transfer into this one", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("combobox", { name: /^From/ }));
    await userEvent.click(screen.getByRole("option", { name: /^Emergency/ }));
    await userEvent.type(within(form).getByLabelText(/Amount/), "300");
    await userEvent.click(within(form).getByRole("button", { name: "Add GH₵ 300" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "transfer",
          fundId: "em",
          toFundId: "laptop",
          amountMinor: 30000,
        }),
      ),
    );
  });

  it("moves to another pot, and asks which before sending anything", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Emergency" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("button", { name: "Move" }));
    expect(within(form).getByRole("button", { name: "Move" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(form).getByRole("button", { name: "All · GH₵ 5,000" }));
    await userEvent.click(within(form).getByRole("button", { name: "Move GH₵ 5,000" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Choose the pot to move it to.");
    expect(addTxn).not.toHaveBeenCalled();
    await userEvent.click(within(form).getByRole("combobox", { name: /^To/ }));
    await userEvent.click(screen.getByRole("option", { name: /^Laptop/ }));
    await userEvent.click(within(form).getByRole("button", { name: "Move GH₵ 5,000" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "transfer",
          fundId: "em",
          toFundId: "laptop",
          amountMinor: 500000,
        }),
      ),
    );
  });

  it("takes out back to cash on hand", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("button", { name: "Take out" }));
    expect(within(form).queryByRole("combobox", { name: /^From/ })).toBeNull();
    await userEvent.type(within(form).getByLabelText(/Amount/), "100");
    await userEvent.click(within(form).getByRole("button", { name: "Take out GH₵ 100" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({ type: "withdrawal", fundId: "laptop", amountMinor: 10000 }),
      ),
    );
  });

  it("asks which pot first from Move money in the header, on any view", async () => {
    render(
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Move money" }));
    const drawer = screen.getByRole("dialog", { name: "Move money" });
    expect(within(drawer).queryByLabelText(/Amount/)).toBeNull();
    await userEvent.click(within(drawer).getByRole("combobox", { name: /^Pot/ }));
    await userEvent.click(screen.getByRole("option", { name: /^Laptop/ }));
    await userEvent.type(within(drawer).getByLabelText(/Amount/), "50");
    await userEvent.click(within(drawer).getByRole("button", { name: "Add GH₵ 50" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({ type: "deposit", fundId: "laptop", amountMinor: 5000 }),
      ),
    );
  });

  it("keeps the drawer open with the server's refusal", async () => {
    addTxn.mockRejectedValueOnce(new Error("Someone else changed your finances."));
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("button", { name: "Take out" }));
    await userEvent.type(within(form).getByLabelText(/Amount/), "50");
    await userEvent.click(within(form).getByRole("button", { name: "Take out GH₵ 50" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Someone else changed your finances.",
    );
    expect(screen.getByRole("dialog", { name: "Money for Laptop" })).toBeInTheDocument();
  });

  it("won't take out or move more than the pot holds, and hides the overdrawn preview", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("button", { name: "Move" }));
    await userEvent.type(within(form).getByLabelText(/Amount/), "5000");
    expect(within(form).queryByRole("progressbar")).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "Move GH₵ 5,000" }));
    // The pot to move to is asked for first.
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Choose the pot to move it to.",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Take out" }));
    await userEvent.click(within(form).getByRole("button", { name: "Take out GH₵ 5,000" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Laptop holds GH₵ 1,900.00, less than that.",
    );
    expect(addTxn).not.toHaveBeenCalled();
  });

  it("won't add more from another pot than that pot holds", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Emergency" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.click(within(form).getByRole("combobox", { name: /From/ }));
    await userEvent.click(await screen.findByRole("option", { name: /^Laptop/ }));
    await userEvent.type(within(form).getByLabelText(/Amount/), "2000");
    await userEvent.click(within(form).getByRole("button", { name: "Add GH₵ 2,000" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Laptop holds GH₵ 1,900.00, less than that.",
    );
    expect(addTxn).not.toHaveBeenCalled();
  });

  it("asks for a number more than zero", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    const amount = within(form).getByLabelText(/Amount/);
    await userEvent.type(amount, "abc");
    await userEvent.click(within(form).getByRole("button", { name: /^Add (money|GH)/ }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Amounts must be numbers");
    expect(amount).toHaveFocus();
    await userEvent.clear(amount);
    await userEvent.type(amount, "0");
    await userEvent.click(within(form).getByRole("button", { name: /^Add (money|GH)/ }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Enter an amount more than zero.",
    );
    expect(addTxn).not.toHaveBeenCalled();
  });

  it("sends exactly today's date, the amount and the trimmed note", async () => {
    await openPots();
    await userEvent.click(screen.getByRole("button", { name: "Add money to Laptop" }));
    const form = screen.getByRole("form", { name: "Add money" });
    await userEvent.type(within(form).getByLabelText(/Amount/), "25");
    await userEvent.type(within(form).getByLabelText(/^Note/), "  bonus  ");
    await userEvent.click(within(form).getByRole("button", { name: "Add GH₵ 25" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith({
        type: "deposit",
        fundId: "laptop",
        toFundId: "",
        date: "2026-12-14",
        amountMinor: 2500,
        category: "",
        note: "bonus",
      }),
    );
  });
});
