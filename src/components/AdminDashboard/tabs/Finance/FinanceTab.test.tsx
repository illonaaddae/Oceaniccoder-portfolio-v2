import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";
import { currentMonth } from "@/utils/finance/ledger";
import { DateField } from "./ui";

const list = vi.fn();
const addTxn = vi.fn();
const setExpectedStatus = vi.fn();
const saveFund = vi.fn();
const deleteFund = vi.fn();
const saveExpected = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    addTxn: (t: unknown) => addTxn(t),
    setExpectedStatus: (id: string, status: string) => setExpectedStatus(id, status),
    saveFund: (f: unknown, version: unknown) => saveFund(f, version),
    deleteFund: (id: unknown, version: unknown) => deleteFund(id, version),
    saveExpected: (e: unknown, version: unknown) => saveExpected(e, version),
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
  moneyPlans: [],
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

/** Opens a pot's drawer from its tile on Pots (Pots already open). */
async function openPot(name: string) {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.getByRole("dialog", { name });
}

/** Opens the tab on one of its areas. */
async function renderArea(name: string | RegExp) {
  const result = renderTab();
  await userEvent.click(await screen.findByRole("button", { name }));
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
    renderTab();
    // Now: cash on hand is income less spending and savings; expected money isn't in it.
    // The headline figures aren't h3s under the h1, which would skip a level.
    expect(await screen.findByRole("group", { name: "Cash on hand" })).toHaveTextContent(
      "GH₵ 160.00",
    );
    expect(screen.queryByRole("heading", { level: 3, name: "Cash on hand" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Pots" }));
    const wealth = await screen.findByRole("region", { name: "Wealth" });
    expect(within(wealth).getByText("House Fund")).toBeInTheDocument();
    expect(within(wealth).queryByText("New laptop")).toBeNull();
    const goals = screen.getByRole("region", { name: "Goals" });
    const laptop = within(goals).getByRole("listitem", { name: "New laptop" });
    // 300 saved of a 1,000 target; the 700 still expected is not added in.
    expect(within(laptop).getByText("GH₵ 300")).toBeInTheDocument();
    expect(within(laptop).getByText("of GH₵ 1,000")).toBeInTheDocument();
  });

  it("shows the day's cedi rates under Coming in", async () => {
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
    await renderArea(/^Coming in/);
    const card = await screen.findByRole("region", { name: "Cedi rates" });
    expect(within(card).getByText("US$1 = GH₵ 11.91")).toBeInTheDocument();
  });

  it("refuses a withdrawal of more than the fund holds before asking the server", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    const pot = await openPot("New laptop");
    await userEvent.click(within(pot).getByRole("button", { name: "Take out of New laptop" }));
    const form = screen.getByRole("form", { name: "Take out money" });
    await userEvent.type(within(form).getByLabelText(/Amount/), "500");
    await userEvent.click(within(form).getByRole("button", { name: "Take out GH₵ 500" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "New laptop holds GH₵ 300.00, less than that.",
    );
    expect(within(form).getByLabelText(/Amount/)).toHaveFocus();
    expect(addTxn).not.toHaveBeenCalled();
  });

  it("offers a fund with no history the money it already held, recorded as an opening balance", async () => {
    list
      .mockReset()
      .mockResolvedValue({ ...data, funds: [...data.funds, fund("r", "Rent", "rent")] });
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "opening", 250000, "r") });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    // Only the fund with no history offers it; a fund with money offers Take out.
    const laptop = await openPot("New laptop");
    expect(within(laptop).queryByRole("button", { name: /^Set what it already holds/ })).toBeNull();
    expect(within(laptop).getByRole("button", { name: /^Take out/ })).toBeInTheDocument();
    await userEvent.click(within(laptop).getByRole("button", { name: "Close" }));
    const rent = await openPot("Rent");
    expect(within(rent).queryByRole("button", { name: /^Take out/ })).toBeNull();
    await userEvent.click(
      within(rent).getByRole("button", { name: "Set what it already holds for Rent" }),
    );
    await userEvent.type(within(rent).getByLabelText(/Amount/), "2500");
    await userEvent.click(within(rent).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Money it already held: Rent" })).toBeNull(),
    );
    expect(addTxn).toHaveBeenCalledWith(
      expect.objectContaining({ type: "opening", amountMinor: 250000, fundId: "r" }),
    );
  });

  it("offers no way to pay for something straight from a wealth fund", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    const wealth = await openPot("House Fund");
    expect(within(wealth).getByRole("button", { name: /^Take out/ })).toBeInTheDocument();
    expect(within(wealth).queryByRole("button", { name: /^Pay for something/ })).toBeNull();
    await userEvent.click(within(wealth).getByRole("button", { name: "Close" }));
    const goal = await openPot("New laptop");
    expect(
      within(goal).getByRole("button", { name: "Pay for something from New laptop" }),
    ).toBeInTheDocument();
    await userEvent.click(within(goal).getByRole("button", { name: "Close" }));

    await userEvent.click(screen.getByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    expect(screen.getByText(/^No funds yet/)).toBeInTheDocument();
    unmount();

    list.mockReset().mockResolvedValue({
      ...data,
      funds: [{ ...fund("old", "Old phone", "goal"), archived: true }],
      txns: [],
      expected: [],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    expect(screen.getByText(/^Every fund is archived/)).toBeInTheDocument();
  });

  it("names each pot's buttons after the pot, and shows its history", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    // The tile's + has no text, so its name says what it does and to which pot.
    const tile = screen.getByRole("listitem", { name: "House Fund" });
    expect(within(tile).getByRole("button", { name: "Add money to House Fund" })).toBeVisible();
    const house = await openPot("House Fund");
    // Each name starts with the visible text, for speech input.
    expect(
      within(house).getByRole("button", { name: "Add money to House Fund" }),
    ).toHaveTextContent(/^Add money$/);
    expect(within(house).getByRole("button", { name: "Edit House Fund" })).toHaveTextContent(
      /^Edit$/,
    );
    await userEvent.click(within(house).getByRole("button", { name: "Close" }));
    const laptop = await openPot("New laptop");
    expect(within(laptop).getByRole("button", { name: "Archive New laptop" })).toHaveTextContent(
      /^Archive$/,
    );
    const history = within(laptop).getByRole("region", { name: "New laptop history" });
    expect(within(history).getByText("+GH₵ 300.00")).toBeInTheDocument();
    await userEvent.click(within(laptop).getByRole("button", { name: "Close" }));

    await userEvent.click(screen.getByRole("button", { name: /^Coming in/ }));
    const row = screen.getByRole("listitem", { name: "Client balance" });
    expect(within(row).getByRole("button", { name: "Not coming: Client balance" })).toBeVisible();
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
      // The payday plan is the budget: transport 500 and upkeep 800 (its starting figures).
      profile: {
        ...stamp,
        id: "profile",
        kind: "profile",
        salaries: [{ from: "2020-01", amountMinor: 300000 }],
        payday: 25,
        savingsSharePct: 0,
        emergencyMonths: 3,
        shortTermSharePct: 50,
        startTransportMinor: 50000,
        startUpkeepMinor: 80000,
        transportCategory: "Transport",
        rentFundId: "",
        shortTermFundId: "",
        longTermFundId: "",
      },
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Activity" }));
    const amountOf = (type: string) =>
      within(screen.getByRole("row", { name: new RegExp(type) })).getAllByRole("cell")[3];
    expect(amountOf("Money in")).toHaveTextContent(/^\+GH₵ 500\.00$/);
    expect(amountOf("Taken out of a fund")).toHaveTextContent(/^\+GH₵ 15\.00$/);
    expect(amountOf("Paid from a fund")).toHaveTextContent(/^GH₵ 20\.00Cash unchanged$/);
    expect(amountOf("Starting balance")).toHaveTextContent(/^GH₵ 25\.00Cash unchanged$/);
    expect(within(screen.getByRole("table")).getAllByText(/^−GH₵/)).toHaveLength(2);
  });

  it("starts fund selects empty when the saved fund is archived", async () => {
    const old = { ...fund("old", "Old phone", "goal"), archived: true };
    list.mockReset().mockResolvedValue({
      ...data,
      funds: [...data.funds, old],
      expected: [{ ...data.expected[0], depositFundId: "old" }],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /^Coming in/ }));
    await userEvent.click(screen.getByRole("button", { name: "It arrived: Client balance" }));
    expect(screen.getByRole("combobox", { name: /^Put it/ })).toHaveAccessibleName(
      "Put it Keep as cash",
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Client balance" }));
    expect(screen.getByRole("combobox", { name: /^When it arrives/ })).toHaveAccessibleName(
      "When it arrives Keep as cash",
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

    await userEvent.click(await screen.findByRole("button", { name: /^Coming in/ }));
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

    await userEvent.click(screen.getByRole("button", { name: "Pots" }));
    const house = await openPot("House Fund");
    const archive = within(house).getByRole("button", { name: "Archive House Fund" });
    await userEvent.click(archive);
    expect(archive).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Enter}");
    finishArchive();
    await waitFor(() => expect(archive).not.toHaveAttribute("aria-disabled"));
    expect(saveFund).toHaveBeenCalledTimes(1);
  });

  it("saves an edit with the version now on screen, after money moved elsewhere", async () => {
    // Money goes into another pot, then House Fund is edited.
    list
      .mockReset()
      .mockResolvedValueOnce(data)
      .mockResolvedValue({ ...data, version: '"v2"' });
    addTxn.mockResolvedValueOnce({ txn: txn("t9", "deposit", 1000, "g") });
    saveFund.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    await userEvent.click(screen.getByRole("button", { name: "Add money to New laptop" }));
    const move = screen.getByRole("form", { name: "Add money" });
    await userEvent.type(within(move).getByLabelText(/Amount/), "10");
    await userEvent.click(within(move).getByRole("button", { name: "Add GH₵ 10" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "Add money" })).toBeNull());
    expect(addTxn).toHaveBeenCalledWith(
      expect.objectContaining({ type: "deposit", amountMinor: 1000, fundId: "g" }),
    );

    const house = await openPot("House Fund");
    await userEvent.click(within(house).getByRole("button", { name: "Edit House Fund" }));
    await userEvent.click(within(house).getByRole("button", { name: "Save fund" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "Edit House Fund" })).toBeNull());
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund).toHaveBeenCalledWith(
      expect.objectContaining({ id: "w", expectedUpdatedAt: stamp.updatedAt }),
      '"v2"',
    );
  });

  it("sends the time a fund had when its edit form opened, and shows the server's refusal", async () => {
    // Another browser tab renamed House Fund after this form opened.
    const message = "This changed since you opened it. Cancel and open it again.";
    saveFund.mockReset().mockRejectedValue(new Error(message));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    const house = await openPot("House Fund");
    await userEvent.click(within(house).getByRole("button", { name: "Edit House Fund" }));
    await userEvent.click(within(house).getByRole("button", { name: "Save fund" }));
    expect(await within(house).findByRole("alert")).toHaveTextContent(message);
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund).toHaveBeenCalledWith(
      expect.objectContaining({ id: "w", expectedUpdatedAt: stamp.updatedAt }),
      '"v1"',
    );
  });

  it("sends an expected-income edit the time its record had when the form opened", async () => {
    const v1 = data;
    // Each refresh brings the record back changed by another tab.
    const changed = (version: string, updatedAt: string) => ({
      ...v1,
      expected: [{ ...v1.expected[0], updatedAt }],
      version,
    });
    list.mockReset().mockResolvedValueOnce(v1).mockResolvedValue(changed('"v2"', "2026-02-01"));
    saveExpected.mockReset().mockResolvedValue({});
    renderTab();

    await userEvent.click(await screen.findByRole("button", { name: /^Coming in/ }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Client balance" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh" })).not.toHaveAttribute("aria-disabled"),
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
  });

  it("sends no opened-on time when a form creates a record", async () => {
    list.mockReset().mockResolvedValue(data);
    saveFund.mockReset().mockResolvedValue({});
    saveExpected.mockReset().mockResolvedValue({});
    renderTab();

    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    await userEvent.click(screen.getByRole("button", { name: "New fund" }));
    await userEvent.type(screen.getByLabelText(/^Name/), "Car");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New fund" })).toBeNull());
    expect(saveFund).toHaveBeenCalledTimes(1);
    expect(saveFund.mock.calls[0][0].expectedUpdatedAt).toBeUndefined();

    await userEvent.click(screen.getByRole("button", { name: /^Coming in/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add expected income" }));
    await userEvent.type(screen.getByLabelText(/^From/), "Bonus");
    await userEvent.type(screen.getByLabelText(/^Amount/), "100");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Add expected income" })).toBeNull(),
    );
    expect(saveExpected).toHaveBeenCalledTimes(1);
    expect(saveExpected.mock.calls[0][0].expectedUpdatedAt).toBeUndefined();
  });

  it("moves focus into a form as it opens and back to its button when it closes", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    const plus = screen.getByRole("button", { name: "Add money to New laptop" });
    await userEvent.click(plus);
    const drawer = screen.getByRole("dialog", { name: "Money for New laptop" });
    expect(drawer).toHaveFocus();
    const form = within(drawer).getByRole("form", { name: "Add money" });
    const amount = within(form).getByLabelText(/Amount/);

    // A refused amount puts focus back on the amount.
    await userEvent.type(amount, "lots");
    await userEvent.click(within(form).getByRole("button", { name: "Add money" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Amounts must be numbers");
    expect(amount).toHaveFocus();

    await userEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(plus).toHaveFocus();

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
    await userEvent.click(await screen.findByRole("button", { name: /^Coming in/ }));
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
    await renderArea("Pots");
    await screen.findByRole("region", { name: "Wealth" });
    let finish!: () => void;
    list.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve(data))));
    const refresh = screen.getByRole("button", { name: "Refresh" });
    await userEvent.click(refresh);
    expect(refresh).toHaveAttribute("aria-disabled", "true");
    expect(refresh).toHaveFocus();
    await userEvent.click(refresh);
    finish();
    await waitFor(() => expect(refresh).not.toHaveAttribute("aria-disabled"));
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
  });

  it("says so when the ledger can't load instead of showing zeros", async () => {
    list.mockReset().mockRejectedValue(new Error("Sign in to the dashboard and try again."));
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign in to the dashboard");
    expect(screen.queryByText("Personal wealth")).toBeNull();
  });
  it("archives a pot from its drawer, sending the fund with archived set", async () => {
    saveFund.mockReset().mockResolvedValue({});
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    const pot = await openPot("New laptop");
    // It has history, so it can be archived but not deleted.
    expect(within(pot).queryByRole("button", { name: "Delete New laptop" })).toBeNull();
    await userEvent.click(within(pot).getByRole("button", { name: "Archive New laptop" }));
    await waitFor(() =>
      expect(saveFund).toHaveBeenCalledWith(
        expect.objectContaining({ id: "g", archived: true }),
        '"v1"',
      ),
    );
  });

  it("deletes a pot with no history only once it is confirmed", async () => {
    list
      .mockReset()
      .mockResolvedValue({ ...data, funds: [...data.funds, fund("e", "Empty pot", "goal")] });
    deleteFund.mockReset().mockResolvedValue({ deleted: "e" });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
    let pot = await openPot("Empty pot");
    await userEvent.click(within(pot).getByRole("button", { name: "Delete Empty pot" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(deleteFund).not.toHaveBeenCalled();
    pot = screen.getByRole("dialog", { name: "Empty pot" });
    await userEvent.click(within(pot).getByRole("button", { name: "Delete Empty pot" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteFund).toHaveBeenCalledWith("e", '"v1"'));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Empty pot" })).toBeNull());
  });
});
