import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";

const list = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");

const goal = (name: string, fields: Partial<Fund> = {}): Fund => ({
  scope: "me",
  createdAt: "2026-11-01",
  updatedAt: "2026-11-01",
  id: name.toLowerCase(),
  kind: "fund",
  name,
  group: "goal",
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

const ledger = (funds: Fund[]): FinanceData => ({
  funds,
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  bills: [],
});

async function openFunds() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
}

/** A pot's tile on Pots. */
const tile = (name: string) => screen.findByRole("listitem", { name });

/** Opens a pot's drawer from its tile. */
async function card(name: string) {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.getByRole("dialog", { name });
}

describe("Pots goals", () => {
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
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-06T10:00:00Z") });
  });
  afterEach(() => vi.useRealTimers());

  it("shows what an inflating goal will cost by its date, and saves toward that", async () => {
    list.mockResolvedValue(
      ledger([goal("House", { targetMinor: 1000000, targetDate: "2028-12-06", inflationPct: 10 })]),
    );
    await openFunds();
    const house = await card("House");
    expect(
      within(house).getByText(
        /With prices rising 10% a year, it will cost about GH₵\s?12,102\.00 by 6 Dec 2028/,
      ),
    ).toBeInTheDocument();
    expect(within(house).getByText("Target (today's prices)")).toBeInTheDocument();
    expect(within(house).getByText(/GH₵\s?12,102\.00 still to save/)).toBeInTheDocument();
  });

  it("isn't reached until the inflated target is saved", async () => {
    list.mockResolvedValue({
      ...ledger([
        goal("House", { targetMinor: 1000000, targetDate: "2028-12-06", inflationPct: 10 }),
      ]),
      txns: [
        {
          scope: "me",
          createdAt: "2026-11-01",
          updatedAt: "2026-11-01",
          id: "t1",
          kind: "txn",
          type: "opening",
          date: "2026-11-01",
          amountMinor: 1100000,
          fundId: "house",
          toFundId: "",
          category: "",
          note: "",
        },
      ],
    });
    await openFunds();
    const house = await card("House");
    expect(within(house).queryByText(/Target reached/)).not.toBeInTheDocument();
    expect(within(house).getByText(/GH₵\s?1,102\.00 still to save/)).toBeInTheDocument();
  });

  it("shows no price rise for a goal without a date, or for other funds", async () => {
    list.mockResolvedValue(
      ledger([
        goal("Car", { targetMinor: 1000000, inflationPct: 10 }),
        goal("Savings", {
          group: "wealth",
          targetMinor: 1000000,
          targetDate: "2028-12-06",
          inflationPct: 10,
        }),
      ]),
    );
    await openFunds();
    const car = await card("Car");
    expect(within(car).queryByText(/prices rising/)).not.toBeInTheDocument();
    await userEvent.click(within(car).getByRole("button", { name: "Close" }));
    expect(within(await card("Savings")).queryByText(/prices rising/)).not.toBeInTheDocument();
  });

  it("marks high and low priority goals, and not normal ones", async () => {
    list.mockResolvedValue(
      ledger([goal("House", { priority: 1 }), goal("Car", { priority: 3 }), goal("Phone")]),
    );
    await openFunds();
    expect(within(await tile("House")).getByText("High priority")).toBeInTheDocument();
    expect(within(await tile("Car")).getByText("Low priority")).toBeInTheDocument();
    expect(within(await tile("Phone")).queryByText(/priority/)).not.toBeInTheDocument();
  });
});
