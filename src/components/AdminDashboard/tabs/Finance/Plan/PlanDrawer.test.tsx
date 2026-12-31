import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, MoneyPlan, MoneyPot, Profile } from "@/types/finance";
import { STARTER_POTS } from "@/utils/finance/moneyPlan";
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

const saveButton = (drawer: HTMLElement, name: RegExp | string = /^Save/) =>
  within(drawer).getByRole("button", { name });

describe("Plan drawer", () => {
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
    saveMoneyPlan.mockReset().mockResolvedValue({ moneyPlan });
    toast.success.mockReset();
    toast.error.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts a new plan from the starter pots and the salary, every amount empty", async () => {
    list.mockResolvedValue(ledger({ moneyPlans: [] }));
    const drawer = await openDrawer("Set up your monthly plan");
    const names = within(drawer)
      .getAllByRole("textbox", { name: /^Pot \d+ name$/ })
      .map((input) => (input as HTMLInputElement).value);
    expect(names).toEqual(STARTER_POTS.map((p) => p.name));
    expect(within(drawer).getByLabelText(/^Salary/)).toHaveValue("4000");
    expect(within(drawer).getByRole("textbox", { name: "Market amount (GH₵)" })).toHaveValue("");
    expect(within(drawer).getByText("Left to place GH₵ 4,000.00")).toBeInTheDocument();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps Save disabled until the pots add up to the salary", async () => {
    const drawer = await openDrawer("Edit plan");
    const live = within(drawer).getByText("All placed");
    expect(live.closest("[aria-live='polite']")).not.toBeNull();
    expect(saveButton(drawer)).not.toHaveAttribute("aria-disabled");

    const market = within(drawer).getByRole("textbox", { name: "Market amount (GH₵)" });
    await userEvent.clear(market);
    await userEvent.type(market, "700");
    expect(within(drawer).getByText("Left to place GH₵ 100.00")).toBeInTheDocument();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton(drawer));
    expect(saveMoneyPlan).not.toHaveBeenCalled();

    await userEvent.type(market, "0");
    expect(within(drawer).getByText("GH₵ 6,200.00 more than the salary")).toBeInTheDocument();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");

    await userEvent.clear(market);
    await userEvent.type(market, "800");
    expect(within(drawer).getByText("All placed")).toBeInTheDocument();
    expect(saveButton(drawer)).not.toHaveAttribute("aria-disabled");
  });

  it("saves the plan in place with when it was opened, then closes with a toast", async () => {
    const drawer = await openDrawer("Edit plan");
    const market = within(drawer).getByRole("textbox", { name: "Market amount (GH₵)" });
    await userEvent.clear(market);
    await userEvent.type(market, "600");
    const savings = within(drawer).getByRole("textbox", { name: "Savings amount (GH₵)" });
    await userEvent.clear(savings);
    await userEvent.type(savings, "1400");
    await userEvent.click(saveButton(drawer, "Save plan"));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    expect(saveMoneyPlan).toHaveBeenCalledWith({
      startsOn: "2026-12",
      salaryMinor: 300000,
      pots: [POTS[0], { ...POTS[1], monthlyMinor: 60000 }, { ...POTS[2], monthlyMinor: 140000 }],
      raiseRule: moneyPlan.raiseRule,
      gigRule: moneyPlan.gigRule,
      expectedUpdatedAt: "2026-11-20T08:00:00.000Z",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Saved your monthly plan");
  });

  it("saves a new plan with the starter pots, the default rules and expectNew", async () => {
    list.mockResolvedValue(ledger({ moneyPlans: [] }));
    const drawer = await openDrawer("Set up your monthly plan");
    await userEvent.type(
      within(drawer).getByRole("textbox", { name: "Rent amount (GH₵)" }),
      "2500",
    );
    await userEvent.type(
      within(drawer).getByRole("textbox", { name: "Market amount (GH₵)" }),
      "1,500",
    );
    await userEvent.click(saveButton(drawer, "Save plan"));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    const sent = saveMoneyPlan.mock.calls[0][0];
    expect(sent).toEqual({
      startsOn: "2026-12",
      salaryMinor: 400000,
      pots: STARTER_POTS.map((p) =>
        p.id === "rent"
          ? { ...p, monthlyMinor: 250000 }
          : p.id === "market"
            ? { ...p, monthlyMinor: 150000 }
            : p,
      ),
      raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
      gigRule: { investPct: 50 },
      expectNew: true,
    });
  });

  it("saves as a new plan from a later month, keeping the old one", async () => {
    const drawer = await openDrawer("Edit plan");
    expect(saveButton(drawer)).toHaveAccessibleName("Save plan");
    await userEvent.click(within(drawer).getByRole("button", { name: "Starts in next month" }));
    await userEvent.click(saveButton(drawer, "Save as a new plan from January 2027"));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    const sent = saveMoneyPlan.mock.calls[0][0];
    expect(sent).toMatchObject({ startsOn: "2027-01", pots: POTS, expectNew: true });
    expect(sent).not.toHaveProperty("expectedUpdatedAt");
    expect(toast.success).toHaveBeenCalledWith("Saved a new plan from January 2027");
  });

  it("refuses a new plan for a month that already has one, before asking the server", async () => {
    list.mockResolvedValue(
      ledger({
        moneyPlans: [moneyPlan, { ...moneyPlan, id: "moneyplan-2027-01", startsOn: "2027-01" }],
      }),
    );
    const drawer = await openDrawer("Edit plan");
    await userEvent.click(within(drawer).getByRole("button", { name: "Starts in next month" }));
    await userEvent.click(saveButton(drawer, "Save as a new plan from January 2027"));
    expect(within(drawer).getByRole("alert")).toHaveTextContent(
      "There is already a plan from January 2027.",
    );
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });

  it("adds, moves and removes pots, giving a new pot an id from its name", async () => {
    const drawer = await openDrawer("Edit plan");
    await userEvent.click(within(drawer).getByRole("button", { name: "Add pot" }));
    const name = within(drawer).getByRole("textbox", { name: "Pot 4 name" });
    expect(name).toHaveFocus();
    await userEvent.type(name, "Rent!");
    await userEvent.click(within(drawer).getByRole("button", { name: "Move Rent! up" }));
    await userEvent.click(within(drawer).getByRole("button", { name: "Remove Savings" }));
    await userEvent.type(
      within(drawer).getByRole("textbox", { name: "Rent! amount (GH₵)" }),
      "1200",
    );
    await userEvent.click(saveButton(drawer, "Save plan"));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    const sent = saveMoneyPlan.mock.calls[0][0];
    expect(sent.pots.map((p: MoneyPot) => [p.id, p.name, p.monthlyMinor])).toEqual([
      ["rent", "Rent", 100000],
      ["market", "Market", 80000],
      ["rent-2", "Rent!", 120000],
    ]);
    expect(sent.pots[2]).toMatchObject({ role: "upkeep", location: "bank", fundId: "" });
  });

  it("sets a pot's role, place, fund, target and repeat", async () => {
    const drawer = await openDrawer("Edit plan");
    await userEvent.click(within(drawer).getByRole("combobox", { name: /^Market fund/ }));
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["No fund", "Rent fund"]);
    await userEvent.click(screen.getByRole("option", { name: "Rent fund" }));
    await userEvent.click(within(drawer).getByRole("combobox", { name: /^Market role/ }));
    await userEvent.click(screen.getByRole("option", { name: "Saving for something" }));
    await userEvent.click(within(drawer).getByRole("combobox", { name: /^Market where it sits/ }));
    await userEvent.click(screen.getByRole("option", { name: "MoMo" }));
    await userEvent.click(within(drawer).getByRole("combobox", { name: /^Market repeats/ }));
    await userEvent.click(screen.getByRole("option", { name: "Every 3 months" }));
    await userEvent.type(
      within(drawer).getByRole("textbox", { name: "Market target (GH₵)" }),
      "2400",
    );
    await userEvent.click(saveButton(drawer, "Save plan"));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    expect(saveMoneyPlan.mock.calls[0][0].pots[1]).toEqual({
      ...POTS[1],
      role: "goal",
      location: "momo",
      fundId: "rent",
      targetMinor: 240000,
      everyMonths: 3,
    });
  });

  it("shows a pot's bad amount and the server's refusal inline", async () => {
    const drawer = await openDrawer("Edit plan");
    const name = within(drawer).getByRole("textbox", { name: "Pot 2 name" });
    await userEvent.clear(name);
    await userEvent.click(saveButton(drawer, "Save plan"));
    expect(within(drawer).getByText("Name the pot.")).toBeInTheDocument();
    expect(name).toHaveFocus();
    expect(saveMoneyPlan).not.toHaveBeenCalled();

    await userEvent.type(name, "Food");
    saveMoneyPlan.mockRejectedValue(
      new Error("This changed since you opened it. Cancel and open it again."),
    );
    await userEvent.click(saveButton(drawer, "Save plan"));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent(
      "This changed since you opened it. Cancel and open it again.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
