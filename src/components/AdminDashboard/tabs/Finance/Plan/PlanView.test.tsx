import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, MoneyPlan, MoneyPot, Profile, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../../ConfirmContext";
import type { FinanceState } from "../useFinance";

const list = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
  },
}));

const { default: FinanceTab } = await import("../FinanceTab");
const { PlanView } = await import("./PlanView");

// Made-up figures only.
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
  shortTermFundId: "",
  longTermFundId: "",
};

const opening: Txn = {
  ...stamp,
  id: "o",
  kind: "txn",
  type: "opening",
  date: "2026-11-01",
  amountMinor: 800000,
  fundId: "rent",
  toFundId: "",
  category: "",
  note: "",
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
  pot("rent", "Rent", "rent", "achieve", 150000, { fundId: "rent" }),
  pot("emergency-money", "Emergency money", "emergency", "bank", 100000, {
    fundId: "emergency",
    targetMinor: 1000000,
  }),
  pot("market", "Market", "upkeep", "cash", 120000),
  pot("transport", "Transport", "transport", "cash", 50000),
  pot("light", "Light", "bills", "momo", 30000),
  pot("internet", "Internet", "bills", "bank", 25000),
  pot("personal-care", "Personal care", "goal", "achieve", 20000, {
    dueDate: "2027-01-10",
    everyMonths: 3,
  }),
  pot("family", "Extras", "upkeep", "bank", 105000),
];

const moneyPlan = (fields: Partial<MoneyPlan> = {}): MoneyPlan => ({
  ...stamp,
  id: "moneyplan-2026-12",
  kind: "moneyplan",
  startsOn: "2026-12",
  salaryMinor: 600000,
  pots: POTS,
  raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
  gigRule: { investPct: 70 },
  ...fields,
});

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [
    fund("rent", "Rent", "rent", { targetMinor: 1000000, targetDate: "2027-02-01" }),
    fund("emergency", "Emergency", "emergency"),
  ],
  txns: [opening],
  budgets: [],
  moneyPlans: [moneyPlan()],
  expected: [],
  profile,
  plans: [],
  version: '"v1"',
  ...fields,
});

async function openPlan() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Plan" }));
  return screen.findByRole("region", { name: "Finance: Plan" });
}

describe("Plan view", () => {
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
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sits right after Now in the view switch", async () => {
    render(
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>,
    );
    const views = await screen.findByRole("group", { name: "Finance views" });
    const names = within(views)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(names.slice(0, 3)).toEqual(["Now", "Plan", "Pots"]);
  });

  it("shows the plan's figures, bare under their labels", async () => {
    const view = await openPlan();
    const totals = within(view).getByRole("region", { name: "Totals" });
    expect(within(totals).getByRole("group", { name: "Salary" })).toHaveTextContent("GH₵ 6,000.00");
    // Rent, emergency and personal care are saved: 1,500 + 1,000 + 200.
    expect(within(totals).getByRole("group", { name: "Saved" })).toHaveTextContent("GH₵ 2,700.00");
    expect(within(totals).getByRole("group", { name: "Costs" })).toHaveTextContent("GH₵ 3,300.00");
    const without = within(totals).getByRole("group", { name: "Without a job" });
    expect(without).toHaveTextContent("GH₵ 0.00");
    expect(without).not.toHaveTextContent("Should be 0");
  });

  it("warns in words when some salary has no pot", async () => {
    list.mockResolvedValue(ledger({ moneyPlans: [moneyPlan({ salaryMinor: 650000 })] }));
    const view = await openPlan();
    const without = within(view).getByRole("group", { name: "Without a job" });
    expect(without).toHaveTextContent("GH₵ 500.00");
    expect(without).toHaveTextContent("Should be 0");
  });

  it("shows one card per pot with its amount, place, balance and dates", async () => {
    const view = await openPlan();
    const pots = within(view).getByRole("list", { name: "Pots" });
    expect(within(pots).getAllByRole("listitem", { name: /.+/ })).toHaveLength(POTS.length);

    const rent = within(pots).getByRole("listitem", { name: "Rent" });
    expect(within(rent).getByText("Achieve")).toBeInTheDocument();
    expect(within(rent).getByText("GH₵ 1,500")).toBeInTheDocument();
    expect(within(rent).getByText("GH₵ 8,000")).toBeInTheDocument();
    expect(within(rent).getByText("Renews")).toBeInTheDocument();
    expect(within(rent).getByText("1 Feb 2027")).toBeInTheDocument();
    expect(within(rent).getByRole("progressbar", { name: /Rent/ })).toHaveAttribute(
      "aria-valuenow",
      "80",
    );
    expect(within(rent).queryByText(/Short by/)).not.toBeInTheDocument();

    // A goal pot with nothing saved yet falls behind before it is spent.
    const personalCare = within(pots).getByRole("listitem", { name: "Personal care" });
    expect(within(personalCare).getByText("Short by GH₵ 400 by 10 Jan")).toBeInTheDocument();
    expect(within(personalCare).getByText("10 Jan 2027")).toBeInTheDocument();
    expect(within(personalCare).getByRole("progressbar")).toBeInTheDocument();

    const market = within(pots).getByRole("listitem", { name: "Market" });
    expect(within(market).getByText("Cash")).toBeInTheDocument();
    expect(within(market).queryByText("Balance")).not.toBeInTheDocument();
    expect(within(market).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      within(within(pots).getByRole("listitem", { name: "Light" })).getByText("MoMo"),
    ).toBeInTheDocument();
  });

  it("lists the payday checklist in its three groups", async () => {
    const view = await openPlan();
    const checklist = within(view).getByRole("region", { name: "Payday checklist" });
    const group = (name: string) =>
      Array.from(
        within(checklist).getByRole("list", { name }).querySelectorAll("li"),
        (li) => li.querySelector(".fin-plan-check-name")?.textContent,
      );
    expect(group("Move")).toEqual(["Rent", "Personal care", "Emergency money"]);
    expect(group("Withdraw in cash")).toEqual(["Market", "Transport"]);
    expect(group("Leave in bank or MoMo")).toEqual(["Light", "Internet", "Extras"]);
    expect(
      within(within(checklist).getByRole("list", { name: "Withdraw in cash" })).getByText(
        "GH₵ 1,200",
      ),
    ).toBeInTheDocument();
  });

  it("moves what payday moves after the month's change, as Now does", async () => {
    list.mockResolvedValue(
      ledger({
        plans: [
          {
            ...stamp,
            id: "plan-2026-12",
            kind: "plan",
            month: "2026-12",
            overrides: { rentMinor: 100000 },
          },
        ],
      }),
    );
    const view = await openPlan();
    const move = within(view).getByRole("list", { name: "Move" });
    const rent = within(move).getByText("Rent").closest("li")!;
    expect(rent).toHaveTextContent("GH₵ 1,000");
    expect(rent).not.toHaveTextContent("GH₵ 1,500");
    // The card still shows the plan's own monthly amount.
    const card = within(view).getByRole("listitem", { name: "Rent" });
    expect(within(card).getByText("GH₵ 1,500")).toBeInTheDocument();
  });

  it("offers to set up a plan when there is none", async () => {
    list.mockResolvedValue(ledger({ moneyPlans: [] }));
    const view = await openPlan();
    expect(within(view).getByRole("heading", { name: "No monthly plan yet" })).toBeInTheDocument();
    expect(
      within(view).getByRole("button", { name: "Set up your monthly plan" }),
    ).toBeInTheDocument();
    expect(within(view).queryByRole("region", { name: "Totals" })).not.toBeInTheDocument();
  });

  it("calls onEdit from the empty state", async () => {
    const onEdit = vi.fn();
    const state = { data: ledger({ moneyPlans: [] }) } as unknown as FinanceState;
    render(<PlanView state={state} onEdit={onEdit} />);
    await userEvent.click(screen.getByRole("button", { name: "Set up your monthly plan" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("ignores a plan that starts after the next payday", async () => {
    list.mockResolvedValue(ledger({ moneyPlans: [moneyPlan({ startsOn: "2027-02" })] }));
    const view = await openPlan();
    expect(within(view).getByRole("heading", { name: "No monthly plan yet" })).toBeInTheDocument();
  });
});
