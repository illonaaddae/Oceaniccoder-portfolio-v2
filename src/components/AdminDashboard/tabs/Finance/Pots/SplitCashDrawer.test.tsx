import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, FundGroup, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";

const list = vi.fn();
const splitCash = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    splitCash: (input: unknown, v: unknown) => splitCash(input, v),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const fund = (id: string, name: string, group: FundGroup): Fund => ({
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
});
const income: Txn = {
  ...stamp,
  id: "in",
  kind: "txn",
  type: "income",
  date: "2026-11-01",
  amountMinor: 241000,
  fundId: "",
  toFundId: "",
  category: "Salary",
  note: "",
};
const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [fund("rent", "Rent", "rent"), fund("em", "Emergency fund", "emergency")],
  txns: [income],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  bills: [],
  ...fields,
});

async function openSplit() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Split my cash" }));
  return screen.getByRole("dialog", { name: "Split my cash" });
}

describe("Split my cash", () => {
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
    list.mockReset();
    splitCash.mockReset();
    list.mockResolvedValue(ledger());
    splitCash.mockResolvedValue({ txns: [] });
  });
  afterEach(() => vi.clearAllMocks());

  it("moves the amounts typed into each pot, in one request", async () => {
    const form = await openSplit();
    // Cash on hand, and all of it staying as cash until something is typed.
    expect(within(form).getAllByText("GH₵ 2,410.00")).toHaveLength(2);
    await userEvent.type(within(form).getByLabelText(/^Rent/), "1500");
    await userEvent.type(within(form).getByLabelText(/^Emergency fund/), "200");
    expect(within(form).getByText("GH₵ 710.00")).toBeInTheDocument(); // stays as cash
    await userEvent.click(
      within(form).getByRole("button", { name: /Move GH₵ 1,700.00 into pots/ }),
    );
    await waitFor(() => expect(splitCash).toHaveBeenCalledTimes(1));
    expect(splitCash.mock.calls[0][0].deposits).toEqual([
      { fundId: "rent", amountMinor: 150000 },
      { fundId: "em", amountMinor: 20000 },
    ]);
  });

  it("refuses more than the cash on hand, and nothing at all", async () => {
    const form = await openSplit();
    const move = () => within(form).getByRole("button", { name: /^Move/ });
    await userEvent.click(move());
    expect(
      await within(form).findByText("Put an amount into at least one pot."),
    ).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText(/^Rent/), "3000");
    await userEvent.click(move());
    expect(
      await within(form).findAllByText(
        "The pots add up to GH₵ 590.00 more than your cash on hand.",
      ),
    ).not.toHaveLength(0);
    expect(splitCash).not.toHaveBeenCalled();
  });

  it("isn't offered without cash on hand", async () => {
    list.mockResolvedValue(ledger({ txns: [] }));
    render(
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>,
    );
    await screen.findByRole("button", { name: "Move money" });
    expect(screen.queryByRole("button", { name: "Split my cash" })).toBeNull();
  });
});
