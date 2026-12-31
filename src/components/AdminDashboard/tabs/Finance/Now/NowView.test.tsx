import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ExpectedIncome, FinanceData, Fund, Profile, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";

const list = vi.fn();
const addTxn = vi.fn();
const recordPayday = vi.fn();
const undoPayday = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    addTxn: (t: unknown, version: unknown) => addTxn(t, version),
    recordPayday: (p: unknown, version: unknown) => recordPayday(p, version),
    undoPayday: (month: unknown, version: unknown) => undoPayday(month, version),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const fund = (
  id: string,
  name: string,
  group: Fund["group"],
  fields: Partial<Fund> = {},
): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name,
  group,
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
  ...fields,
});

const profile: Profile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-12", amountMinor: 600000 }],
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  startTransportMinor: 40000,
  startUpkeepMinor: 120000,
  transportCategory: "Transport",
  rentFundId: "rent",
  shortTermFundId: "short",
  longTermFundId: "long",
};

const txn = (id: string, fields: Partial<Txn>): Txn => ({
  ...stamp,
  id,
  kind: "txn",
  type: "deposit",
  date: "2026-12-06",
  amountMinor: 0,
  fundId: "",
  toFundId: "",
  category: "",
  note: "",
  ...fields,
});

// GH₵ 8,000 already saved for rent, so each payday tops it up by GH₵ 1,400.
const rentSaved = txn("o", {
  type: "opening",
  date: "2026-11-01",
  amountMinor: 800000,
  fundId: "rent",
});

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [
    fund("rent", "Rent", "rent", { targetMinor: 1080000, targetDate: "2027-02-01" }),
    fund("emergency", "Emergency", "emergency"),
    fund("short", "Treasury bills", "wealth"),
    fund("long", "Unit trust", "wealth"),
  ],
  txns: [rentSaved],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile,
  plans: [],
  version: '"v1"',
  ...fields,
});

/** The ledger once the December payday is recorded. */
const paid = () =>
  ledger({
    txns: [
      rentSaved,
      txn("payday-2026-12", { type: "income", amountMinor: 600000, category: "Salary" }),
      txn("payday-2026-12-1", { amountMinor: 140000, fundId: "rent" }),
      txn("payday-2026-12-2", { amountMinor: 120000, fundId: "emergency" }),
      txn("payday-2026-12-3", { amountMinor: 90000, fundId: "short" }),
      txn("payday-2026-12-4", { amountMinor: 90000, fundId: "long" }),
    ],
  });

function renderTab() {
  return render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
}

describe("Now", () => {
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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00"));
    list.mockReset().mockResolvedValue(ledger());
    addTxn.mockReset().mockResolvedValue({ txn: {} });
    recordPayday.mockReset().mockResolvedValue({ txns: [] });
    undoPayday.mockReset().mockResolvedValue({ deleted: 5 });
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("records the whole payday in one go and moves focus to Undo", async () => {
    list.mockResolvedValueOnce(ledger()).mockResolvedValue(paid());
    renderTab();
    const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
    expect(within(card).getByText("In 19 days")).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: "I got paid" }));
    const form = within(card).getByRole("form", { name: "Record this payday" });
    expect(within(form).getByLabelText(/^Salary received/)).toHaveValue("6000");
    expect(within(form).getByLabelText(/^Rent \(GH₵\)/)).toHaveValue("1400");
    await userEvent.click(
      within(form).getByRole("button", { name: "Move GH₵ 4,400.00 into pots" }),
    );
    await waitFor(() => expect(recordPayday).toHaveBeenCalled());
    const [sent, version] = recordPayday.mock.calls[0];
    expect(version).toBe('"v1"');
    expect(sent).toMatchObject({ month: "2026-12", amountMinor: 600000, date: "2026-12-06" });
    expect(sent.deposits).toHaveLength(4);
    expect(sent.deposits).toEqual(
      expect.arrayContaining([
        { fundId: "rent", amountMinor: 140000 },
        { fundId: "emergency", amountMinor: 120000 },
        { fundId: "short", amountMinor: 90000 },
        { fundId: "long", amountMinor: 90000 },
      ]),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus());
    expect(screen.getByRole("status")).toHaveTextContent("Salary recorded. 4 pots filled.");
    expect(within(card).getByText("Paid")).toBeInTheDocument();
  });

  it("moves less when a pot is lowered, and refuses pots over the salary", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "I got paid" }));
    const form = screen.getByRole("form", { name: "Record this payday" });
    const rent = within(form).getByLabelText(/^Rent \(GH₵\)/);
    await userEvent.clear(rent);
    await userEvent.type(rent, "9000");
    await userEvent.click(within(form).getByRole("button", { name: /^Move GH₵/ }));
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "The pots add up to GH₵ 6,000.00 more than the salary.",
    );
    expect(recordPayday).not.toHaveBeenCalled();
    await userEvent.clear(rent);
    await userEvent.type(rent, "0");
    await userEvent.click(within(form).getByRole("button", { name: /^Move GH₵/ }));
    await waitFor(() => expect(recordPayday).toHaveBeenCalled());
    expect(recordPayday.mock.calls[0][0].deposits).toHaveLength(3);
  });

  it("dates a late recording on the payday itself", async () => {
    vi.setSystemTime(new Date("2026-12-28T10:00:00"));
    renderTab();
    const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
    expect(within(card).getByText("Not recorded")).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: "I got paid" }));
    await userEvent.click(screen.getByRole("button", { name: /^Move GH₵/ }));
    await waitFor(() => expect(recordPayday).toHaveBeenCalled());
    expect(recordPayday.mock.calls[0][0].date).toBe("2026-12-25");
  });

  it("returns focus to I got paid on Cancel", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "I got paid" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "I got paid" })).toHaveFocus());
  });

  it("undoes a recorded payday and moves focus back to I got paid", async () => {
    list.mockResolvedValueOnce(paid()).mockResolvedValue(ledger());
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(undoPayday).toHaveBeenCalledWith("2026-12", '"v1"'));
    await waitFor(() => expect(screen.getByRole("button", { name: "I got paid" })).toHaveFocus());
    expect(screen.getByRole("status")).toHaveTextContent(
      "Payday undone. Nothing moved into the pots.",
    );
  });

  it("keeps a failed undo on screen with the server's message", async () => {
    list.mockResolvedValue(paid());
    undoPayday.mockRejectedValue(new Error("This changed since you opened it."));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This changed since you opened it.");
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });

  it("opens the split's lines from Change the split, and Done goes back", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Change the split" }));
    expect(screen.getByRole("list", { name: "The split" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change the split" })).toHaveFocus(),
    );
  });

  describe("the payday picture", () => {
    // GH₵ 1,000 against rent 1,400, transport 400 and upkeep 1,200: GH₵ 2,000 short.
    const short = (fields: Partial<FinanceData> = {}) =>
      ledger({
        profile: { ...profile, salaries: [{ from: "2026-12", amountMinor: 100000 }] },
        txns: [
          rentSaved,
          txn("e", {
            type: "opening",
            date: "2026-11-01",
            amountMinor: 900000,
            fundId: "emergency",
          }),
        ],
        expected: [
          {
            ...stamp,
            id: "ama",
            kind: "expected",
            source: "Ama Mensah",
            amountMinor: 500000,
            expectedDate: "2026-12-20",
            note: "",
            depositFundId: "",
            status: "expected",
            receivedTxnIds: [],
          } satisfies ExpectedIncome,
        ],
        ...fields,
      });

    it("draws a covered payday as a flow, a short one as bars, and remembers her pick", async () => {
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      const views = within(card).getByRole("group", { name: "Show the payday as" });
      expect(within(views).getByRole("button", { name: "Flow" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(card).queryByRole("switch")).not.toBeInTheDocument();
      await userEvent.click(within(views).getByRole("button", { name: "Bars" }));
      expect(within(views).getByRole("button", { name: "Bars" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(localStorage.getItem("finance-payday-view")).toBe("bars");
    });

    it("keeps an investment share with no pot set as cash, not as going into a pot", async () => {
      list.mockResolvedValue(ledger({ profile: { ...profile, longTermFundId: "" } }));
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      await userEvent.click(within(card).getByRole("button", { name: "Bars" }));
      const split = within(card).getByRole("list", { name: "This payday's split" });
      const cash = within(split).getByText("Stays as cash").closest("li")!;
      expect(within(cash).getByText("no investment pot set")).toBeInTheDocument();
      const invest = within(split).getByText("Invest").closest("li")!;
      expect(within(invest).getByText(/^short-term /)).toBeInTheDocument();
      expect(within(invest).queryByText(/long-term/)).toBeNull();
    });

    it("opens a short payday on bars, with what isn't covered", async () => {
      list.mockResolvedValue(short());
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      expect(within(card).getByRole("button", { name: "Bars" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(card).getByRole("heading", { name: "Cover the GH₵ 2,000.00" })).toBeVisible();
      const split = within(card).getByRole("list", { name: "This payday's split" });
      // Rent's last GH₵ 400 and all of transport's GH₵ 400.
      expect(within(split).getAllByText("GH₵ 400.00 not covered")).toHaveLength(2);
      expect(within(split).getByText("GH₵ 1,200.00 not covered")).toBeInTheDocument();
    });

    it("counts a client payment toward the payday without recording anything", async () => {
      list.mockResolvedValue(short());
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      const ama = within(card).getByRole("switch", { name: "Ama Mensah · GH₵ 5,000.00" });
      expect(ama).toHaveAttribute("aria-checked", "false");
      await userEvent.click(ama);
      expect(ama).toHaveAttribute("aria-checked", "true");
      const split = within(card).getByRole("list", { name: "This payday's split" });
      expect(within(split).queryByText(/not covered/)).not.toBeInTheDocument();
      expect(within(split).getByText("Into pots")).toBeInTheDocument();
      expect(within(split).getByText("GH₵ 3,000.00")).toBeInTheDocument();
      // The same picture as a flow.
      await userEvent.click(within(card).getByRole("button", { name: "Flow" }));
      expect(within(card).getByRole("switch", { name: /^Ama Mensah/ })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      expect(within(card).queryByText(/not covered/)).not.toBeInTheDocument();
      expect(addTxn).not.toHaveBeenCalled();
      expect(recordPayday).not.toHaveBeenCalled();
    });

    it("takes only what is missing from emergency savings, and says what it leaves", async () => {
      list.mockResolvedValue(short());
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      const emergency = within(card).getByRole("switch", { name: /^Emergency savings/ });
      expect(within(card).getByText(/^Would use GH₵ 2,000.00, leaving/)).toBeInTheDocument();
      expect(emergency).toHaveAccessibleDescription(/^Would use GH₵ 2,000.00, leaving/);
      await userEvent.click(emergency);
      expect(within(card).getByText(/^Uses GH₵ 2,000.00, leaving/)).toBeInTheDocument();
      expect(screen.getByRole("status", { name: "" })).toHaveTextContent("This payday is covered.");
      const split = within(card).getByRole("list", { name: "This payday's split" });
      expect(within(split).queryByText(/not covered/)).not.toBeInTheDocument();
      expect(within(split).queryByText("Into pots")).not.toBeInTheDocument();
    });

    it("leaves out client payments going into the rent fund or due after the next payday", async () => {
      const base = short();
      list.mockResolvedValue(
        short({
          expected: [
            { ...base.expected[0], id: "r", source: "For rent", depositFundId: "rent" },
            { ...base.expected[0], id: "l", source: "Later", expectedDate: "2027-01-26" },
          ],
        }),
      );
      renderTab();
      const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
      expect(
        within(card)
          .getAllByRole("switch")
          .map((s) => s.textContent),
      ).toEqual(["Emergency savings · GH₵ 9,000.00"]);
    });

    it("opens the split from Lower spending", async () => {
      list.mockResolvedValue(short());
      renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "Lower spending" }));
      expect(screen.getByRole("list", { name: "The split" })).toBeInTheDocument();
    });
  });

  describe("quick record", () => {
    it("records what was typed and says so", async () => {
      renderTab();
      const form = await screen.findByRole("form", { name: "Quick record" });
      const input = within(form).getByLabelText("Record money");
      await userEvent.type(input, "spent 45 trotro");
      expect(input).toHaveAccessibleDescription(/Reads as: /);
      await userEvent.click(within(form).getByRole("button", { name: "Record" }));
      await waitFor(() => expect(addTxn).toHaveBeenCalled());
      expect(addTxn.mock.calls[0][0]).toMatchObject({
        type: "expense",
        amountMinor: 4500,
        category: "Transport",
        date: "2026-12-06",
      });
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Recorded: Spending, GH₵ 45.00, Transport, Today, From cash",
        ),
      );
      expect(input).toHaveValue("");
    });

    it("moves money into a named fund", async () => {
      renderTab();
      const input = await screen.findByLabelText("Record money");
      await userEvent.type(input, "500 into emergency");
      await userEvent.click(screen.getByRole("button", { name: "Record" }));
      await waitFor(() => expect(addTxn).toHaveBeenCalled());
      expect(addTxn.mock.calls[0][0]).toMatchObject({
        type: "deposit",
        amountMinor: 50000,
        fundId: "emergency",
      });
    });

    it("says what is missing and sends nothing", async () => {
      renderTab();
      const input = await screen.findByLabelText("Record money");
      await userEvent.type(input, "spent on lunch");
      await userEvent.click(screen.getByRole("button", { name: "Record" }));
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAccessibleDescription(/Add an amount, like 45 or 1,200\.50\./);
      expect(input).toHaveFocus();
      expect(addTxn).not.toHaveBeenCalled();
    });

    it("offers examples while empty, and a tapped one fills the box to edit", async () => {
      renderTab();
      const form = await screen.findByRole("form", { name: "Quick record" });
      const examples = within(form).getByRole("group", { name: "Examples" });
      await userEvent.click(within(examples).getByRole("button", { name: "spent 45 trotro" }));
      const input = within(form).getByLabelText("Record money");
      expect(input).toHaveValue("spent 45 trotro");
      expect(input).toHaveFocus();
      // Typed: the examples give way to what will be recorded.
      expect(within(form).queryByRole("group", { name: "Examples" })).toBeNull();
      expect(within(form).getByText("Will record")).toBeInTheDocument();
      await userEvent.click(within(form).getByRole("button", { name: "Record" }));
      await waitFor(() => expect(addTxn).toHaveBeenCalled());
      expect(addTxn.mock.calls[0][0]).toMatchObject({ type: "expense", amountMinor: 4500 });
    });

    it("opens the full form under Activity from More options", async () => {
      renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "More options" }));
      expect(await screen.findByRole("form", { name: "Record a transaction" })).toBeInTheDocument();
    });
  });
});
