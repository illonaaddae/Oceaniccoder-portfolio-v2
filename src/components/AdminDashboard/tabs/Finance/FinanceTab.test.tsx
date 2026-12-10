import { describe, it, expect, vi, beforeAll, beforeEach, onTestFinished } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";
import { addMonths, currentMonth } from "@/utils/finance/ledger";
import { DateField, monthLabel } from "./ui";

const list = vi.fn();
const addTxn = vi.fn();
const setExpectedStatus = vi.fn();
const saveFund = vi.fn();
const saveExpected = vi.fn();
const saveBudget = vi.fn();
const deleteTxn = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    addTxn: (t: unknown) => addTxn(t),
    setExpectedStatus: (id: string, status: string) => setExpectedStatus(id, status),
    saveFund: (f: unknown, version: unknown) => saveFund(f, version),
    saveExpected: (e: unknown, version: unknown) => saveExpected(e, version),
    saveBudget: (b: unknown, version: unknown) => saveBudget(b, version),
    deleteTxn: (id: string, version: unknown) => deleteTxn(id, version),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
const month = currentMonth();

function fund(id: string, name: string, group: Fund["group"], targetMinor = 0): Fund {
  return {
    ...stamp,
    id,
    kind: "fund",
    name,
    group,
    targetMinor,
    targetDate: "",
    monthlyMinor: 1000,
    institution: "",
    notes: "",
    archived: false,
    sort: 0,
    items: [],
  };
}
function txn(id: string, type: Txn["type"], amountMinor: number, fundId = ""): Txn {
  return {
    ...stamp,
    id,
    kind: "txn",
    type,
    date: `${month}-01`,
    amountMinor,
    fundId,
    toFundId: "",
    category: "",
    note: "",
  };
}

const data: FinanceData = {
  funds: [fund("w", "House Fund", "wealth"), fund("g", "New laptop", "goal", 100000)],
  txns: [
    txn("t1", "income", 50000),
    txn("t2", "deposit", 4000, "w"),
    txn("t3", "deposit", 30000, "g"),
  ],
  budgets: [],
  profile: null,
  plans: [],
  expected: [
    {
      ...stamp,
      id: "e1",
      kind: "expected",
      source: "Client balance",
      amountMinor: 70000,
      expectedDate: "",
      note: "",
      depositFundId: "g",
      status: "expected",
      receivedTxnIds: [],
    },
  ],
  version: '"v1"',
};

function renderTab() {
  return render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
}

/** The tab opens on Plan; these tests are about Overview. */
async function renderOverview() {
  const result = renderTab();
  await userEvent.click(await screen.findByRole("button", { name: "Overview" }));
  return result;
}

describe("FinanceTab", () => {
  beforeAll(() => {
    // Recharts' ResponsiveContainer needs it; jsdom has none.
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
    list.mockReset().mockResolvedValue(data);
    addTxn.mockReset();
  });

  it("keeps wealth apart from money reserved for spending, and leaves expected money out", async () => {
    await renderOverview();
    const wealth = await screen.findByRole("region", { name: "Wealth being built" });
    expect(within(wealth).getByText("House Fund")).toBeInTheDocument();
    expect(within(wealth).queryByText("New laptop")).toBeNull();

    const reserved = screen.getByRole("region", { name: "Reserved for upcoming spending" });
    expect(within(reserved).getByText("New laptop")).toBeInTheDocument();
    // 300 saved of a 1,000 target; the 700 still expected is not added in.
    expect(within(reserved).getAllByText("GH₵ 300.00").length).toBeGreaterThan(0);
    expect(screen.getByRole("progressbar", { name: "New laptop progress" })).toHaveAttribute(
      "aria-valuenow",
      "30",
    );

    // The hero labels aren't h3s under the h1, which would skip a level.
    expect(screen.queryByRole("heading", { level: 3, name: "Cash on hand" })).toBeNull();
    const cash = screen.getByText("Cash on hand").parentElement!;
    expect(within(cash).getByText("GH₵ 160.00")).toBeInTheDocument();
  });

  it("shows the day's cedi rates on Overview", async () => {
    list.mockReset().mockResolvedValue({
      ...data,
      rates: [
        {
          id: "rate-2026-12-07",
          day: "2026-12-07",
          usd: 11.9066,
          gbp: 15.1214,
          eur: 12.978,
          source: "https://www.exchangerate-api.com",
          fetchedAt: "2026-12-07T08:00:00.000Z",
        },
      ],
    });
    await renderOverview();
    const card = await screen.findByRole("region", { name: "Cedi rates" });
    expect(within(card).getByText("US$1 = GH₵ 11.91")).toBeInTheDocument();
  });

  it("only asks for a budget when there isn't one for the month", async () => {
    const { unmount } = await renderOverview();
    expect(await screen.findByText("Set a budget to see the plan")).toBeInTheDocument();
    unmount();

    list.mockReset().mockResolvedValue({
      ...data,
      budgets: [
        {
          ...stamp,
          id: "b1",
          kind: "budget",
          month,
          netIncomeMinor: 100000,
          lines: [{ id: "l1", label: "Laptop", amountMinor: 5000, fundId: "g" }],
        },
      ],
    });
    await renderOverview();
    expect(await screen.findByText("Your budget saves nothing into wealth")).toBeInTheDocument();
    expect(screen.queryByText("Set a budget to see the plan")).toBeNull();
  });

  it("shows the server's refusal when a withdrawal is more than the fund holds", async () => {
    addTxn.mockRejectedValueOnce(new Error("New laptop only holds GH₵ 300.00."));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(screen.getByRole("button", { name: "Take out of New laptop" }));
    const form = screen.getByRole("form", { name: "Take money out: New laptop" });
    await userEvent.type(within(form).getByLabelText(/Amount/), "500");
    await userEvent.click(within(form).getByRole("button", { name: "Take out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("only holds GH₵ 300.00");
    expect(addTxn).toHaveBeenCalledWith(
      expect.objectContaining({ type: "withdrawal", amountMinor: 50000, fundId: "g" }),
    );
  });

  it("offers a fund with no history the money it already held, recorded as an opening balance", async () => {
    list
      .mockReset()
      .mockResolvedValue({ ...data, funds: [...data.funds, fund("r", "Rent", "rent")] });
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "opening", 250000, "r") });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    // Only the fund with no history offers it; funds with money also offer Take out.
    expect(screen.getAllByRole("button", { name: /^Set what it already holds/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Take out/ })).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Set what it already holds for Rent" }),
    );
    await userEvent.type(screen.getByLabelText(/Amount/), "2500");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Money it already held: Rent" })).toBeNull(),
    );
    expect(addTxn).toHaveBeenCalledWith(
      expect.objectContaining({ type: "opening", amountMinor: 250000, fundId: "r" }),
    );
  });

  it("offers no way to pay for something straight from a wealth fund", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    const wealth = screen.getByRole("listitem", { name: "House Fund" });
    expect(within(wealth).getByRole("button", { name: /^Take out/ })).toBeInTheDocument();
    expect(within(wealth).queryByRole("button", { name: /^Pay for something/ })).toBeNull();
    const goal = screen.getByRole("listitem", { name: "New laptop" });
    expect(
      within(goal).getByRole("button", { name: "Pay for something from New laptop" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    await userEvent.click(within(form).getByRole("combobox", { name: /^What happened/ }));
    await userEvent.click(screen.getByRole("option", { name: "Paid from a fund" }));
    expect(within(form).getByRole("combobox", { name: /^Fund/ })).toHaveAccessibleName(
      "Fund New laptop",
    );
    await userEvent.click(within(form).getByRole("combobox", { name: /^Fund/ }));
    expect(screen.queryByRole("option", { name: "House Fund" })).toBeNull();
  });

  it("says so when there are no funds to show", async () => {
    list.mockReset().mockResolvedValue({ ...data, funds: [], txns: [], expected: [] });
    const { unmount } = renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    expect(screen.getByText(/^No funds yet/)).toBeInTheDocument();
    unmount();

    list.mockReset().mockResolvedValue({
      ...data,
      funds: [{ ...fund("old", "Old phone", "goal"), archived: true }],
      txns: [],
      expected: [],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    expect(screen.getByText(/^Every fund is archived/)).toBeInTheDocument();
  });

  it("names each row's buttons after the row, and says whether a fund's history is open", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    // Each name starts with the visible text, for speech input.
    expect(screen.getByRole("button", { name: "Add money to House Fund" })).toHaveTextContent(
      /^Add money$/,
    );
    expect(screen.getByRole("button", { name: "Edit House Fund" })).toHaveTextContent(/^Edit$/);
    expect(screen.getByRole("button", { name: "Archive New laptop" })).toHaveTextContent(
      /^Archive$/,
    );
    const toggle = screen.getByRole("button", { name: "History of New laptop" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Hide history of New laptop");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toHaveAccessibleName(
      "New laptop history",
    );

    await userEvent.click(screen.getByRole("button", { name: "Expected" }));
    const row = screen.getByRole("listitem", { name: "Client balance" });
    expect(within(row).getByRole("button", { name: "Not coming: Client balance" })).toBeVisible();
  });

  it("marks a fund the plan only starts paying into later as not started", async () => {
    const later = addMonths(currentMonth(), 2);
    list.mockReset().mockResolvedValue({
      ...data,
      funds: [...data.funds, fund("r", "Next year's rent", "rent", 1200000)],
      budgets: [
        {
          ...stamp,
          id: "b1",
          kind: "budget",
          month: later,
          netIncomeMinor: 100000,
          lines: [{ id: "l1", label: "Rent", amountMinor: 100000, fundId: "r" }],
        },
      ],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    const row = screen.getByRole("listitem", { name: "Next year's rent" });
    expect(within(row).getByText(`Starts ${monthLabel(later)}`)).toBeInTheDocument();
    // Funds with money in them don't get the label.
    const laptop = screen.getByRole("listitem", { name: "New laptop" });
    expect(within(laptop).queryByText(/^Starts/)).toBeNull();
  });

  it("shows spending by category against the plan, with fund payments kept apart", async () => {
    const month = currentMonth();
    list.mockReset().mockResolvedValue({
      ...data,
      txns: [
        ...data.txns,
        { ...txn("s1", "expense", 90000), category: "Food", note: "Market run" },
        { ...txn("s2", "expense", 5000), category: "Transport" },
        { ...txn("s3", "fund_spend", 20000, "g"), category: "New laptop" },
      ],
      budgets: [
        {
          ...stamp,
          id: "b1",
          kind: "budget",
          month,
          netIncomeMinor: 300000,
          lines: [
            { id: "l1", label: "Food", amountMinor: 80000, fundId: "" },
            { id: "l2", label: "Transport", amountMinor: 50000, fundId: "" },
          ],
        },
      ],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Spending" }));
    const where = screen.getByRole("region", { name: "Where it went" });
    expect(within(where).getByText("GH₵ 100.00 over")).toBeInTheDocument();
    expect(within(where).getByText("GH₵ 450.00 left")).toBeInTheDocument();
    // Living costs are 950; the 200 paid from the laptop fund is listed on its own.
    expect(screen.getAllByText("GH₵ 950.00").length).toBeGreaterThan(0);
    const fromFunds = screen.getByRole("region", { name: "Paid from savings" });
    expect(within(fromFunds).getByText("New laptop")).toBeInTheDocument();
    expect(within(fromFunds).getByText("GH₵ 200.00")).toBeInTheDocument();
    expect(within(where).queryByText("New laptop")).toBeNull();
    // A cost with a note leads with it; one without names its category once.
    const biggest = within(screen.getByRole("region", { name: "Biggest costs" })).getAllByRole(
      "listitem",
    );
    expect(biggest[0]).toHaveTextContent(`Market run · Food · ${month}-01`);
    expect(biggest[1]).toHaveTextContent(new RegExp(`^Transport · ${month}-01GH₵`));
  });

  it("files a payment from a fund under the fund's name, not a spending category", async () => {
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "fund_spend", 10000, "g") });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    await userEvent.click(within(form).getByRole("combobox", { name: /^What happened/ }));
    // A starting balance is only offered from Funds, on a fund with no history.
    expect(screen.queryByRole("option", { name: "Starting balance" })).toBeNull();
    await userEvent.click(screen.getByRole("option", { name: "Paid from a fund" }));
    expect(within(form).queryByRole("combobox", { name: /^Category/ })).toBeNull();
    await userEvent.click(within(form).getByRole("combobox", { name: /^Fund/ }));
    await userEvent.click(screen.getByRole("option", { name: "New laptop" }));
    await userEvent.type(within(form).getByLabelText(/Amount/), "100");
    await userEvent.click(within(form).getByRole("button", { name: "Record" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Record a transaction" })).toBeNull(),
    );
    expect(addTxn).toHaveBeenCalledWith(
      expect.objectContaining({ type: "fund_spend", fundId: "g", category: "New laptop" }),
    );
  });

  it("lets Other take a category name of the owner's own", async () => {
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "expense", 10000) });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    await userEvent.click(within(form).getByRole("combobox", { name: /^Category/ }));
    expect(screen.getByRole("option", { name: "Food & groceries" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "Other" }));
    await userEvent.type(within(form).getByLabelText(/Name the category/), " Hair ");
    await userEvent.type(within(form).getByLabelText(/Amount/), "100");
    await userEvent.click(within(form).getByRole("button", { name: "Record" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({ type: "expense", category: "Hair" }),
      ),
    );
  });

  it("files a typed name that matches a listed category under that category's spelling", async () => {
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "expense", 10000) });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    await userEvent.type(within(form).getByLabelText(/Name the category/), "  food & GROCERIES ");
    await userEvent.type(within(form).getByLabelText(/Amount/), "100");
    await userEvent.click(within(form).getByRole("button", { name: "Record" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({ type: "expense", category: "Food & groceries" }),
      ),
    );
  });

  it("empties the typed category name when the kind of transaction changes", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    await userEvent.type(within(form).getByLabelText(/Name the category/), "Hair");
    const kind = within(form).getByRole("combobox", { name: /What happened/ });
    await userEvent.click(kind);
    await userEvent.click(screen.getByRole("option", { name: "Money in" }));
    await userEvent.click(kind);
    await userEvent.click(screen.getByRole("option", { name: "Spending" }));
    expect(within(form).getByLabelText(/Name the category/)).toHaveValue("");
  });

  it("files Other with no name typed as Other", async () => {
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "expense", 10000) });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    const form = screen.getByRole("form", { name: "Record a transaction" });
    expect(within(form).getByLabelText(/Name the category/)).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText(/Amount/), "100");
    await userEvent.click(within(form).getByRole("button", { name: "Record" }));
    await waitFor(() =>
      expect(addTxn).toHaveBeenCalledWith(
        expect.objectContaining({ type: "expense", category: "Other" }),
      ),
    );
  });

  it("shows each budget plan's months: up to the next plan, or onwards with no end", async () => {
    const plan = (id: string, m: string) => ({
      ...stamp,
      id,
      kind: "budget" as const,
      month: m,
      netIncomeMinor: 100000,
      lines: [],
    });
    list.mockReset().mockResolvedValue({
      ...data,
      budgets: [plan("b2", "2027-02"), plan("b1", "2026-11"), plan("b3", "2027-03")],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Budget" }));
    const all = await screen.findByRole("region", { name: "All plans" });
    expect(within(all).getByText("Nov 2026 to Jan 2027")).toBeInTheDocument();
    expect(within(all).getByText("Feb 2027 only")).toBeInTheDocument();
    expect(within(all).getByText("Mar 2027 onwards")).toBeInTheDocument();
  });

  it("signs only what moves cash in the transactions list", async () => {
    list.mockReset().mockResolvedValue({
      ...data,
      funds: [...data.funds, fund("r", "Rent", "rent")],
      txns: [
        ...data.txns,
        txn("t4", "withdrawal", 1500, "g"),
        txn("t5", "fund_spend", 2000, "g"),
        txn("t6", "opening", 2500, "r"),
      ],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    const rowList = screen.getByRole("list", { name: /^Transactions in / });
    const amountOf = (type: string) => {
      const row = within(rowList)
        .getAllByRole("listitem")
        .find((li) => within(li).queryByText(type));
      return row!.querySelector("[data-amount]");
    };
    expect(amountOf("Money in")).toHaveTextContent(/^\+GH₵ 500\.00$/);
    expect(amountOf("Taken out of a fund")).toHaveTextContent(/^\+GH₵ 15\.00$/);
    expect(amountOf("Paid from a fund")).toHaveTextContent(/^GH₵ 20\.00Cash unchanged$/);
    expect(amountOf("Starting balance")).toHaveTextContent(/^GH₵ 25\.00Cash unchanged$/);
    expect(within(rowList).getAllByText(/^−GH₵/)).toHaveLength(2);
  });

  it("lists transactions as rows a phone can read, with short dates and every button in reach", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    const rowList = screen.getByRole("list", { name: /^Transactions in / });
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    // Safari drops the implicit role once list-style is none.
    expect(rowList).toHaveAttribute("role", "list");
    const rows = within(rowList).getAllByRole("listitem");
    expect(rows).toHaveLength(data.txns.length);
    // DOM order is the phone's reading order: what, amount, date, Delete.
    const cells = [...rows[0].children];
    expect(cells[0]).toHaveAttribute("data-row-name");
    expect(cells[1]).toHaveAttribute("data-amount");
    expect(cells[3]).toContainElement(within(rows[0]).getByRole("button", { name: /^Delete / }));
    // From sm up the grid puts the date first, on one line.
    expect(cells.map((c) => c.className.match(/sm:col-start-\d/)?.[0])).toEqual([
      "sm:col-start-2",
      "sm:col-start-3",
      "sm:col-start-1",
      "sm:col-start-4",
    ]);
    const at = new Date(`${month}-01T00:00:00Z`);
    const opts = { day: "numeric", month: "short", timeZone: "UTC" } as const;
    const day = at.toLocaleDateString("en-GB", opts);
    const full = at.toLocaleDateString("en-GB", { ...opts, year: "numeric" });
    for (const row of rows) {
      expect(within(row).getByText(day)).toBeInTheDocument();
      expect(within(row).queryByText(`${month}-01`)).not.toBeInTheDocument();
      expect(
        within(row).getByRole("button", { name: new RegExp(`^Delete .* on ${full}$`) }),
      ).toBeInTheDocument();
    }
  });

  it("gives the transaction form's text boxes a 44px tap target", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    await userEvent.click(screen.getByRole("button", { name: "Record a transaction" }));
    expect(screen.getByRole("textbox", { name: /^Amount/ }).className).toMatch(/\bmin-h-11\b/);
  });

  it("deletes a transaction from the list, says so, and moves focus to the next row", async () => {
    const two = {
      ...data,
      txns: [
        { ...txn("a", "expense", 1000), date: `${month}-03`, category: "Food" },
        { ...txn("b", "expense", 2000), date: `${month}-02`, category: "Power" },
      ],
    };
    list.mockReset().mockResolvedValue(two);
    deleteTxn.mockReset().mockImplementation(async () => {
      list.mockResolvedValue({ ...two, txns: [two.txns[1]] });
      return { deleted: "a" };
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    const rowList = screen.getByRole("list", { name: /^Transactions in / });
    const [first, second] = within(rowList).getAllByRole("listitem");
    await userEvent.click(within(first).getByRole("button", { name: /^Delete / }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    expect(deleteTxn).toHaveBeenCalledWith("a", '"v1"');
    await waitFor(() => expect(first).not.toBeInTheDocument());
    expect(within(rowList).getAllByRole("listitem")).toHaveLength(1);
    await waitFor(() => expect(second.querySelector("[data-row-name]")).toHaveFocus());
    expect(second.querySelector("[data-row-name]")).toHaveTextContent(/Spending/);
    expect(screen.getAllByRole("status").some((s) => /Deleted/.test(s.textContent ?? ""))).toBe(
      true,
    );
  });

  it("keeps the transaction when the delete is cancelled", async () => {
    deleteTxn.mockReset();
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Transactions" }));
    const rowList = screen.getByRole("list", { name: /^Transactions in / });
    const before = within(rowList).getAllByRole("listitem").length;
    await userEvent.click(within(rowList).getAllByRole("button", { name: /^Delete / })[0]);
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );
    expect(deleteTxn).not.toHaveBeenCalled();
    expect(within(rowList).getAllByRole("listitem")).toHaveLength(before);
  });

  it("puts the views in one labelled navigation and keeps the chosen one in view", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView ??= () => {};
    const spy = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(scrolled);
    onTestFinished(() => spy.mockRestore());
    renderTab();
    const nav = await screen.findByRole("navigation", { name: "Finance views" });
    expect(scrolled).not.toHaveBeenCalled();
    const buttons = within(nav).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Plan",
      "Bills",
      "Brief",
      "Overview",
      "Progress",
      "Funds",
      "Budget",
      "Spending",
      "Transactions",
      "Expected",
    ]);
    for (const b of buttons) expect(b.className).toMatch(/\bmin-h-11\b/);
    expect(within(nav).getByRole("button", { name: "Plan" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    scrolled.mockClear();
    await userEvent.click(within(nav).getByRole("button", { name: "Expected" }));
    expect(within(nav).getByRole("button", { name: "Expected" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.contexts[0]).toBe(within(nav).getByRole("button", { name: "Expected" }));
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ inline: "nearest" }));
  });

  it("starts fund selects empty when the saved fund is archived", async () => {
    const old = { ...fund("old", "Old phone", "goal"), archived: true };
    list.mockReset().mockResolvedValue({
      ...data,
      funds: [...data.funds, old],
      expected: [{ ...data.expected[0], depositFundId: "old" }],
      budgets: [
        {
          ...stamp,
          id: "b1",
          kind: "budget",
          month,
          netIncomeMinor: 100000,
          lines: [{ id: "l1", label: "Phone", amountMinor: 5000, fundId: "old" }],
        },
      ],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
    await userEvent.click(screen.getByRole("button", { name: "It arrived: Client balance" }));
    expect(screen.getByRole("combobox", { name: /^Put it/ })).toHaveAccessibleName(
      "Put it Keep as cash",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Client balance" }));
    expect(screen.getByRole("combobox", { name: /^When it arrives/ })).toHaveAccessibleName(
      "When it arrives Keep as cash",
    );

    await userEvent.click(screen.getByRole("button", { name: "Budget" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit this plan" }));
    expect(screen.getByRole("combobox", { name: /^Type/ })).toHaveAccessibleName(
      "Type Spending (no fund)",
    );
  });

  it("marks an action's button busy while its request runs, keeps focus on it and ignores presses", async () => {
    let finishStatus!: () => void;
    setExpectedStatus
      .mockReset()
      .mockReturnValueOnce(new Promise((resolve) => (finishStatus = () => resolve({}))));
    let finishArchive!: () => void;
    saveFund
      .mockReset()
      .mockReturnValueOnce(new Promise((resolve) => (finishArchive = () => resolve({}))));
    renderTab();

    await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
    const notComing = screen.getByRole("button", { name: "Not coming: Client balance" });
    await userEvent.click(notComing);
    expect(notComing).toHaveAttribute("aria-disabled", "true");
    expect(notComing).toHaveFocus();
    expect(screen.getByRole("button", { name: "It arrived: Client balance" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(notComing);
    finishStatus();
    await waitFor(() => expect(notComing).not.toHaveAttribute("aria-disabled"));
    expect(setExpectedStatus).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Funds" }));
    const archive = screen.getByRole("button", { name: "Archive House Fund" });
    await userEvent.click(archive);
    expect(archive).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Enter}");
    finishArchive();
    await waitFor(() => expect(archive).not.toHaveAttribute("aria-disabled"));
    expect(saveFund).toHaveBeenCalledTimes(1);
  });

  it("lets an edit form save after an unrelated change, with the version now on screen", async () => {
    // Money goes into another fund while House Fund's edit form is open.
    list
      .mockReset()
      .mockResolvedValueOnce(data)
      .mockResolvedValue({ ...data, version: '"v2"' });
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "deposit", 1000, "g") });
    saveFund.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit House Fund" }));
    await userEvent.click(screen.getByRole("button", { name: "Add money to New laptop" }));
    const move = screen.getByRole("form", { name: "Add money: New laptop" });
    await userEvent.type(within(move).getByLabelText(/Amount/), "10");
    await userEvent.click(within(move).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Add money: New laptop" })).toBeNull(),
    );

    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "Edit House Fund" })).toBeNull());
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund).toHaveBeenCalledWith(
      expect.objectContaining({ id: "w", expectedUpdatedAt: stamp.updatedAt }),
      '"v2"',
    );
  });

  it("refuses a save from a form opened before another tab changed its record, even after Refresh", async () => {
    // Another tab renamed House Fund after this form opened; Refresh brings it in.
    const renamed = { ...data.funds[0], name: "Home", updatedAt: "2026-02-01" };
    list
      .mockReset()
      .mockResolvedValueOnce(data)
      .mockResolvedValue({ ...data, funds: [renamed, data.funds[1]], version: '"v2"' });
    const message = "This changed since you opened it. Cancel and open it again.";
    saveFund.mockReset().mockRejectedValue(new Error(message));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit House Fund" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh" })).toHaveAttribute(
        "aria-disabled",
        "false",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    // The version is current, so only the opened-on time can catch it.
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund).toHaveBeenCalledWith(
      expect.objectContaining({ id: "w", expectedUpdatedAt: stamp.updatedAt }),
      '"v2"',
    );
  });

  it("sends expected-income and budget edits the time their record had when the form opened", async () => {
    const plan = {
      ...stamp,
      id: "b1",
      kind: "budget" as const,
      month,
      netIncomeMinor: 100000,
      lines: [{ id: "l1", label: "Food", amountMinor: 5000, fundId: "" }],
    };
    const v1 = { ...data, budgets: [plan] };
    // Each refresh brings both records back changed by another tab.
    const changed = (version: string, updatedAt: string) => ({
      ...v1,
      expected: [{ ...v1.expected[0], updatedAt }],
      budgets: [{ ...plan, updatedAt }],
      version,
    });
    list.mockReset().mockResolvedValueOnce(v1).mockResolvedValue(changed('"v2"', "2026-02-01"));
    saveExpected.mockReset().mockResolvedValue({});
    saveBudget.mockReset().mockResolvedValue({});
    renderTab();

    await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Client balance" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh" })).toHaveAttribute(
        "aria-disabled",
        "false",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Edit Client balance" })).toBeNull(),
    );
    expect(saveExpected).toHaveBeenCalledTimes(1);
    expect(saveExpected).toHaveBeenCalledWith(
      expect.objectContaining({ id: "e1", expectedUpdatedAt: stamp.updatedAt }),
      '"v2"',
    );

    // The budget editor opens after that refresh, so it starts on 2026-02-01.
    list.mockResolvedValue(changed('"v3"', "2026-03-01"));
    await userEvent.click(screen.getByRole("button", { name: "Budget" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit this plan" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh" })).toHaveAttribute(
        "aria-disabled",
        "false",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Edit monthly plan" })).toBeNull(),
    );
    expect(saveBudget).toHaveBeenCalledTimes(1);
    expect(saveBudget).toHaveBeenCalledWith(
      expect.objectContaining({ month, expectedUpdatedAt: "2026-02-01" }),
      '"v3"',
    );
  });

  it("sends the stored plan's time when the editor moves its start onto a planned month", async () => {
    const plan = (id: string, m: string, updatedAt: string) => ({
      ...stamp,
      updatedAt,
      id,
      kind: "budget" as const,
      month: m,
      netIncomeMinor: 100000,
      lines: [{ id: "l1", label: "Food", amountMinor: 5000, fundId: "" }],
    });
    const next = addMonths(month, 1);
    list.mockReset().mockResolvedValue({
      ...data,
      budgets: [plan("b1", month, "2026-02-01"), plan("b2", next, "2026-02-02")],
    });
    saveBudget.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Budget" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit this plan" }));
    await userEvent.click(screen.getByRole("button", { name: /^Plan starts in.*next month$/i }));
    await userEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Edit monthly plan" })).toBeNull(),
    );
    expect(saveBudget).toHaveBeenCalledTimes(1);
    const [sent] = saveBudget.mock.calls[0];
    expect(sent).toMatchObject({ month: next, expectedUpdatedAt: "2026-02-02" });
    expect(sent.expectNew).toBeUndefined();
  });

  it("refuses two spending lines that are the same category in a different case", async () => {
    const plan = {
      ...stamp,
      id: "b1",
      kind: "budget" as const,
      month,
      netIncomeMinor: 100000,
      lines: [
        { id: "l1", label: "Food", amountMinor: 5000, fundId: "" },
        { id: "l2", label: "Bills", amountMinor: 3000, fundId: "" },
      ],
    };
    list.mockReset().mockResolvedValue({ ...data, budgets: [plan] });
    saveBudget.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Budget" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit this plan" }));
    const second = screen.getByRole("textbox", { name: /^Line 2/ });
    await userEvent.clear(second);
    await userEvent.type(second, " food");
    await userEvent.click(screen.getByRole("button", { name: "Save plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/same category/);
    expect(second).toHaveFocus();
    expect(saveBudget).not.toHaveBeenCalled();
  });

  it("sends no opened-on time when a form creates a record", async () => {
    const plan = {
      ...stamp,
      id: "b1",
      kind: "budget" as const,
      month,
      netIncomeMinor: 100000,
      lines: [],
    };
    list.mockReset().mockResolvedValue({ ...data, budgets: [plan] });
    saveFund.mockReset().mockResolvedValue({});
    saveExpected.mockReset().mockResolvedValue({});
    saveBudget.mockReset().mockResolvedValue({});
    renderTab();

    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(screen.getByRole("button", { name: "New fund" }));
    await userEvent.type(screen.getByLabelText(/^Name/), "Car");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New fund" })).toBeNull());
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund.mock.calls[0][0].expectedUpdatedAt).toBeUndefined();

    await userEvent.click(screen.getByRole("button", { name: "Expected" }));
    await userEvent.click(screen.getByRole("button", { name: "Add expected income" }));
    await userEvent.type(screen.getByLabelText(/^From/), "Bonus");
    await userEvent.type(screen.getByLabelText(/^Amount/), "100");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Add expected income" })).toBeNull(),
    );
    expect(saveExpected).toHaveBeenCalledTimes(1);
    expect(saveExpected.mock.calls[0][0].expectedUpdatedAt).toBeUndefined();

    // A new plan starts as a copy of this one, a month later.
    await userEvent.click(screen.getByRole("button", { name: "Budget" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Start a new plan from the month after" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Edit monthly plan" })).toBeNull(),
    );
    expect(saveBudget).toHaveBeenCalledTimes(1);
    expect(saveBudget.mock.calls[0][0]).toMatchObject({ month: addMonths(month, 1) });
    expect(saveBudget.mock.calls[0][0].expectedUpdatedAt).toBeUndefined();
    // It saw no plan for that month, and says so, so the server can refuse
    // the save if another screen has planned that month since.
    expect(saveBudget.mock.calls[0][0].expectNew).toBe(true);
  });

  it("moves focus into a form as it opens and back to its button when it closes", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(screen.getByRole("button", { name: "Take out of New laptop" }));
    const form = screen.getByRole("form", { name: "Take money out: New laptop" });
    const amount = within(form).getByLabelText(/Amount/);
    expect(amount).toHaveFocus();

    // A refused amount puts focus back on the amount.
    await userEvent.type(amount, "lots");
    await userEvent.click(within(form).getByRole("button", { name: "Take out" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Amounts must be numbers");
    expect(amount).toHaveFocus();

    await userEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Take out of New laptop" })).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "New fund" }));
    expect(screen.getByLabelText(/^Name/)).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByLabelText("Item 1")).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Remove item 1" }));
    expect(screen.getByRole("button", { name: "Add item" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "New fund" })).toHaveFocus();
  });

  it("moves focus to the next row and says what happened when a row leaves its list", async () => {
    const second = { ...data.expected[0], id: "e2", source: "Bonus" };
    list.mockReset().mockResolvedValue({ ...data, expected: [...data.expected, second] });
    setExpectedStatus.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
    list.mockResolvedValue({
      ...data,
      expected: [{ ...data.expected[0], status: "cancelled" }, second],
    });
    await userEvent.click(screen.getByRole("button", { name: "Not coming: Client balance" }));
    const waiting = screen.getByRole("region", { name: "Waiting for" });
    await waitFor(() => expect(within(waiting).getByText("Bonus")).toHaveFocus());
    expect(screen.getByRole("status")).toHaveTextContent("Marked Client balance as not coming");
  });

  it("keeps focus on Refresh while it reloads and ignores repeat presses", async () => {
    await renderOverview();
    await screen.findByRole("region", { name: "Wealth being built" });
    let finish!: () => void;
    list.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve(data))));
    const refresh = screen.getByRole("button", { name: "Refresh" });
    await userEvent.click(refresh);
    expect(refresh).toHaveAttribute("aria-disabled", "true");
    expect(refresh).toHaveFocus();
    await userEvent.click(refresh);
    finish();
    await waitFor(() => expect(refresh).toHaveAttribute("aria-disabled", "false"));
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent(/^Updated \d\d:\d\d$/);
  });

  it("names a required picker by its label, without the visual asterisk", () => {
    render(<DateField label="Paid on" value="" onChange={() => {}} required />);
    const name = screen.getByRole("button", { name: /^Paid on/ }).getAttribute("aria-labelledby")!;
    const label = document.getElementById(name.split(" ")[0])!;
    expect(label.textContent).toBe("Paid on (required)");
  });

  it("reads a date or month field's hint out with the field", async () => {
    render(<DateField label="Paid on" value="" onChange={() => {}} hint="The day it left." />);
    expect(screen.getByRole("button", { name: /^Paid on/ })).toHaveAccessibleDescription(
      "The day it left.",
    );

    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Budget" }));
    await userEvent.click(screen.getByRole("button", { name: "Create a plan" }));
    // The month button opens the picker; previous and next month have their own names.
    const monthButton = screen
      .getAllByRole("button", { name: /^Plan starts in/ })
      .find((b) => b.getAttribute("aria-haspopup") === "dialog");
    expect(monthButton).toHaveAccessibleDescription(
      /^It repeats every month from here, with no end date/,
    );
  });

  it("says so when the ledger can't load instead of showing zeros", async () => {
    list.mockReset().mockRejectedValue(new Error("Sign in to the dashboard and try again."));
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign in to the dashboard");
    expect(screen.queryByText("Personal wealth")).toBeNull();
  });
});
