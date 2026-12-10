import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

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
  await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
}

const card = async (name: string) =>
  (await screen.findByRole("heading", { name })).closest("li") as HTMLElement;

describe("FundsView goals", () => {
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
      within(house).getByText(/About GH₵\s?12,102\.00 by 6 Dec 2028 at 10% a year/),
    ).toBeInTheDocument();
    expect(within(house).getByText(/GH₵\s?12,102\.00 still to save/)).toBeInTheDocument();
  });

  it("marks high and low priority goals, and not normal ones", async () => {
    list.mockResolvedValue(
      ledger([goal("House", { priority: 1 }), goal("Car", { priority: 3 }), goal("Phone")]),
    );
    await openFunds();
    expect(within(await card("House")).getByText("High priority")).toBeInTheDocument();
    expect(within(await card("Car")).getByText("Low priority")).toBeInTheDocument();
    expect(within(await card("Phone")).queryByText(/priority/)).not.toBeInTheDocument();
  });
});
