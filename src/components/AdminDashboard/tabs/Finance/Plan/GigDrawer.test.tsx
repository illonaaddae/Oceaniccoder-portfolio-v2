import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, MoneyPlan, MoneyPot, Profile } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";
import { DashContext } from "../../../shell/DashContext";

const list = vi.fn();
const saveMoneyPlan = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    saveMoneyPlan: (plan: unknown) => saveMoneyPlan(plan),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");

// Made-up figures only.
const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const fund = (id: string, name: string, group: Fund["group"], archived = false): Fund => ({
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
  archived,
  sort: 0,
  items: [],
});

const profile: Profile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-12", amountMinor: 400000 }],
  payday: 25,
  savingsSharePct: 20,
  emergencyMonths: 3,
  shortTermSharePct: 50,
  startTransportMinor: 30000,
  startUpkeepMinor: 90000,
  transportCategory: "Transport",
  rentFundId: "",
  shortTermFundId: "",
  longTermFundId: "",
};

const pot = (
  id: string,
  name: string,
  role: MoneyPot["role"],
  location: MoneyPot["location"],
  monthlyMinor: number,
  fields: Partial<MoneyPot> = {},
): MoneyPot => ({
  id,
  name,
  role,
  location,
  monthlyMinor,
  fundId: "",
  targetMinor: 0,
  dueDate: "",
  everyMonths: 0,
  ...fields,
});

const POTS: MoneyPot[] = [
  pot("rent", "Rent", "rent", "achieve", 100000, { fundId: "rent" }),
  pot("market", "Market", "upkeep", "cash", 80000),
  pot("savings", "Savings", "emergency", "bank", 120000, { targetMinor: 900000 }),
];

const moneyPlan: MoneyPlan = {
  ...stamp,
  updatedAt: "2026-11-20T08:00:00.000Z",
  id: "moneyplan-2026-12",
  kind: "moneyplan",
  startsOn: "2026-12",
  salaryMinor: 300000,
  pots: POTS,
  raiseRule: { savingsPct: 40, livingPct: 40, personalPct: 20 },
  gigRule: { investPct: 60 },
};

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [fund("rent", "Rent fund", "rent"), fund("old", "Old fund", "goal", true)],
  txns: [],
  budgets: [],
  moneyPlans: [moneyPlan],
  expected: [],
  profile,
  plans: [],
  version: '"v1"',
  ...fields,
});

const toast = { success: vi.fn(), error: vi.fn() };

async function openDrawer(button: string) {
  render(
    <DashContext.Provider value={{ toast, refreshWaiting: () => {} }}>
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>
    </DashContext.Provider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Plan" }));
  await userEvent.click(await screen.findByRole("button", { name: button }));
  return screen.findByRole("dialog");
}

// A plan with an emergency pot 9,000.00 short and an invest pot, both with funds.
const gigLedger = () =>
  ledger({
    funds: [
      fund("rent", "Rent fund", "rent"),
      fund("em", "Rainy day fund", "emergency"),
      fund("inv", "Bonds fund", "wealth"),
    ],
    moneyPlans: [
      {
        ...moneyPlan,
        pots: [
          POTS[0],
          POTS[1],
          { ...POTS[2], fundId: "em" },
          pot("bonds", "Bonds", "invest", "achieve", 0, { fundId: "inv" }),
        ],
      },
    ],
  });

const lines = (drawer: HTMLElement) => {
  const split = within(drawer).getByRole("region", { name: "The split" });
  return Object.fromEntries(
    Array.from(split.querySelectorAll("dt")).map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]),
  );
};

describe("Gig money drawer", () => {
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
    list.mockReset().mockResolvedValue(gigLedger());
    saveMoneyPlan.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("splits a made-up gig: emergency first, then the plan's invest share", async () => {
    const drawer = await openDrawer("Gig money");
    const slider = within(drawer).getByRole("slider", { name: "Invested share" });
    expect(slider).toHaveValue("60");
    expect(slider).toHaveAttribute("aria-valuetext", "60%");
    await userEvent.type(within(drawer).getByRole("textbox", { name: /^Amount/ }), "10000");
    // 9,000.00 fills emergency; of the 1,000.00 left, 60% invested, the rest halved.
    expect(lines(drawer)).toEqual({
      "Emergency money": "GH₵ 9,000.00 to Rainy day fund",
      Invest: "GH₵ 600.00 to Bonds fund",
      Rent: "GH₵ 200.00 to Rent fund",
      "For you": "GH₵ 200.00",
    });
    expect(within(drawer).getByText("Record these with Move money.")).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: /^Save/ })).toBeNull();
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });

  it("fills an emergency pot with no target up to the payday plan's", async () => {
    const d = gigLedger();
    const plan = d.moneyPlans![0];
    d.moneyPlans = [
      { ...plan, pots: plan.pots.map((p) => (p.id === "savings" ? { ...p, targetMinor: 0 } : p)) },
    ];
    list.mockResolvedValue(d);
    const drawer = await openDrawer("Gig money");
    await userEvent.type(within(drawer).getByRole("textbox", { name: /^Amount/ }), "5000");
    // Three months of 300.00 transport and 900.00 upkeep: 3,600.00 to emergency.
    expect(lines(drawer)).toEqual({
      "Emergency money": "GH₵ 3,600.00 to Rainy day fund",
      Invest: "GH₵ 840.00 to Bonds fund",
      Rent: "GH₵ 280.00 to Rent fund",
      "For you": "GH₵ 280.00",
    });
  });

  it("moves the split when the invested share changes", async () => {
    const drawer = await openDrawer("Gig money");
    await userEvent.type(within(drawer).getByRole("textbox", { name: /^Amount/ }), "10000");
    const slider = within(drawer).getByRole("slider", { name: "Invested share" });
    fireEvent.change(slider, { target: { value: "80" } });
    expect(slider).toHaveAttribute("aria-valuetext", "80%");
    expect(within(drawer).getByText("80%")).toBeInTheDocument();
    expect(lines(drawer)).toMatchObject({
      Invest: "GH₵ 800.00 to Bonds fund",
      Rent: "GH₵ 100.00 to Rent fund",
      "For you": "GH₵ 100.00",
    });
  });

  it("says when the amount isn't a number and splits nothing", async () => {
    const drawer = await openDrawer("Gig money");
    await userEvent.type(within(drawer).getByRole("textbox", { name: /^Amount/ }), "abc");
    expect(within(drawer).getByText(/Amounts must be numbers/)).toBeInTheDocument();
    expect(lines(drawer)["Emergency money"]).toBe("GH₵ 0.00 to Rainy day fund");
  });
});
