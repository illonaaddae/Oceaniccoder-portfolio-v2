import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

const saveButton = (drawer: HTMLElement) => within(drawer).getByRole("button", { name: /^Save/ });

async function typeInto(drawer: HTMLElement, name: RegExp, text: string) {
  const field = within(drawer).getByRole("textbox", { name });
  await userEvent.clear(field);
  await userEvent.type(field, text);
}

describe("New salary drawer", () => {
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

  it("previews the pots now and new, marking the changed ones in words", async () => {
    const drawer = await openDrawer("New salary");
    expect(within(drawer).getByRole("button", { name: /^Starts in Jan/ })).toHaveTextContent(
      "2027",
    );
    await typeInto(drawer, /^New salary/, "3500");

    const table = within(drawer).getByRole("table", { name: /Pots now and from January 2027/ });
    const row = (name: string) =>
      within(table).getByRole("rowheader", { name }).closest("tr") as HTMLElement;
    const cells = (name: string) =>
      within(row(name))
        .getAllByRole("cell")
        .map((c) => c.textContent);
    // 500.00 more, by a 40/40/20 rule: 200.00 living, 200.00 saved, 100.00 for her.
    expect(cells("Rent")).toEqual(["GH₵ 1,000.00", "GH₵ 1,000.00"]);
    expect(cells("Market")).toEqual(["GH₵ 800.00", "GH₵ 1,000.00 +GH₵ 200.00"]);
    expect(cells("Savings")).toEqual(["GH₵ 1,200.00", "GH₵ 1,400.00 +GH₵ 200.00"]);
    expect(cells("For you")).toEqual(["None", "GH₵ 100.00 +GH₵ 100.00"]);

    const steps = within(drawer).getByRole("list", { name: "Changes" });
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Savings: +GH₵ 200.00", "Market: +GH₵ 200.00", "For you: +GH₵ 100.00"]);
    expect(saveButton(drawer)).not.toHaveAttribute("aria-disabled");
  });

  it("adds a twelfth of the yearly rent rise to rent", async () => {
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "3500");
    await typeInto(drawer, /^Yearly rent rise/, "600");
    const table = within(drawer).getByRole("table");
    const rent = within(table).getByRole("rowheader", { name: "Rent" }).closest("tr");
    expect(rent).toHaveTextContent("GH₵ 1,050.00 +GH₵ 50.00");
  });

  it("shows the gap for a lower salary and keeps Save disabled", async () => {
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "2900");
    expect(
      within(drawer).getByText(
        "The new salary is GH₵ 100.00 less than the pots. Edit the plan to cut them.",
      ),
    ).toBeInTheDocument();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton(drawer));
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });

  it("saves a new plan from the start month with expectNew, keeping the old one", async () => {
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "3500");
    await userEvent.click(saveButton(drawer));
    await waitFor(() => expect(saveMoneyPlan).toHaveBeenCalledTimes(1));
    expect(saveMoneyPlan).toHaveBeenCalledWith({
      startsOn: "2027-01",
      salaryMinor: 350000,
      pots: [
        POTS[0],
        { ...POTS[1], monthlyMinor: 100000 },
        { ...POTS[2], monthlyMinor: 140000 },
        pot("for-you", "For you", "personal", "bank", 10000),
      ],
      raiseRule: moneyPlan.raiseRule,
      gigRule: moneyPlan.gigRule,
      expectNew: true,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Saved a new plan from January 2027");
  });

  it("refuses an empty salary and a month that already has a plan", async () => {
    list.mockResolvedValue(
      ledger({
        moneyPlans: [moneyPlan, { ...moneyPlan, id: "moneyplan-2027-01", startsOn: "2027-01" }],
      }),
    );
    // The January plan is the later one, so it is not the active one in December.
    const drawer = await openDrawer("New salary");
    await userEvent.click(saveButton(drawer));
    expect(within(drawer).getByText("Enter the new salary, more than zero.")).toBeInTheDocument();
    await typeInto(drawer, /^New salary/, "3500");
    await userEvent.click(saveButton(drawer));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent(
      "There is already a plan from January 2027.",
    );
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });

  it("clears a field's refusal once she types in it again", async () => {
    const drawer = await openDrawer("New salary");
    await userEvent.click(saveButton(drawer));
    expect(within(drawer).getByText("Enter the new salary, more than zero.")).toBeInTheDocument();
    await typeInto(drawer, /^New salary/, "3");
    expect(within(drawer).queryByText("Enter the new salary, more than zero.")).toBeNull();
    expect(within(drawer).getByRole("textbox", { name: /^New salary/ })).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("says at once when the salary isn't a number, and Save does nothing", async () => {
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "abc");
    const salary = within(drawer).getByRole("textbox", { name: /^New salary/ });
    expect(salary).toHaveAccessibleDescription(/Amounts must be numbers/);
    expect(salary).toHaveAttribute("aria-invalid", "true");
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton(drawer));
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });

  it("says when the rent rise isn't a number instead of previewing it as nothing", async () => {
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "3500");
    await typeInto(drawer, /^Yearly rent rise/, "3,50");
    expect(
      within(drawer).getByRole("textbox", { name: /^Yearly rent rise/ }),
    ).toHaveAccessibleDescription(/Amounts must be numbers/);
    expect(within(drawer).queryByRole("table")).toBeNull();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
  });

  it("says so when the raise would add a pot to a full plan", async () => {
    const full = Array.from({ length: 30 }, (_, i) =>
      pot(`p${i}`, `Pot ${i}`, i === 0 ? "rent" : "upkeep", "bank", 10000),
    );
    list.mockResolvedValue(
      ledger({ moneyPlans: [{ ...moneyPlan, salaryMinor: 300000, pots: full }] }),
    );
    const drawer = await openDrawer("New salary");
    await typeInto(drawer, /^New salary/, "3500");
    expect(within(drawer).getByText(/A plan holds at most 30 pots/)).toBeInTheDocument();
    expect(saveButton(drawer)).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(saveButton(drawer));
    expect(saveMoneyPlan).not.toHaveBeenCalled();
  });
});
