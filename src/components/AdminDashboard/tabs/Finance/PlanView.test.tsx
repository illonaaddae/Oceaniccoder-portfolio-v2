import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ExpectedIncome, FinanceData, Fund, Profile } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const saveProfile = vi.fn();
const savePlanMonth = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    saveProfile: (p: unknown, version: unknown) => saveProfile(p, version),
    savePlanMonth: (p: unknown, version: unknown) => savePlanMonth(p, version),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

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

const wander = (fields: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  ...stamp,
  id: "wa",
  kind: "expected",
  source: "West Africa Wander",
  amountMinor: 800000,
  expectedDate: "2026-12-20",
  note: "",
  depositFundId: "rent",
  status: "expected",
  receivedTxnIds: [],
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

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [
    fund("rent", "Rent", "rent", { targetMinor: 1080000, targetDate: "2027-02-01" }),
    fund("emergency", "Emergency", "emergency"),
    fund("short", "Treasury bills", "wealth"),
    fund("long", "Unit trust", "wealth"),
  ],
  txns: [],
  budgets: [],
  expected: [wander()],
  profile,
  plans: [],
  version: '"v1"',
  ...fields,
});

function renderTab() {
  return render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
}

/** The amount shown on a plan line. */
async function amountOf(label: string) {
  const name = await screen.findByText(label, { selector: "p" });
  return within(name.closest("li")!).getByText(/^GH₵/).textContent;
}

describe("PlanView", () => {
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
    saveProfile.mockReset().mockResolvedValue({ profile });
    savePlanMonth.mockReset().mockResolvedValue({ plan: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Plan is the first view and opens by default", async () => {
    renderTab();
    const pills = await screen.findAllByRole("button", { pressed: true });
    expect(pills.map((p) => p.textContent)).toContain("Plan");
    expect(await screen.findByRole("heading", { name: "Payday · 25 Dec" })).toBeInTheDocument();
  });

  it("asks to set up the plan when there is no profile", async () => {
    list.mockResolvedValue(
      ledger({ profile: null, funds: [fund("rent", "Rent", "rent", { targetMinor: 1080000 })] }),
    );
    renderTab();
    expect(
      await screen.findByRole("heading", { name: "Set up your payday plan" }),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "6000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      salaries: [{ from: "2026-12", amountMinor: 600000 }],
      payday: 25,
      savingsSharePct: 20,
      emergencyMonths: 3,
      shortTermSharePct: 50,
      rentFundId: "rent",
      transportCategory: "Transport",
    });
    expect(saveProfile.mock.calls[0][1]).toBe('"v1"');
  });

  it("refuses a setup with a zero salary and focuses the field", async () => {
    list.mockResolvedValue(ledger({ profile: null }));
    renderTab();
    await screen.findByRole("heading", { name: "Set up your payday plan" });
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "0");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter your take-home salary");
    expect(screen.getByLabelText(/Take-home salary/)).toHaveFocus();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("shows the split and the rent top-up per payday", async () => {
    renderTab();
    expect(await amountOf("Rent top-up")).toBe("GH₵ 1,400.00");
    expect(await amountOf("Transport")).toBe("GH₵ 400.00");
    expect(await amountOf("Upkeep")).toBe("GH₵ 1,200.00");
    expect(await amountOf("Savings")).toBe("GH₵ 1,200.00");
    expect(await amountOf("Short-term")).toBe("GH₵ 900.00");
    expect(await amountOf("Long-term")).toBe("GH₵ 900.00");
    expect(screen.getByText("GH₵ 1,400.00 from each of the next 2 paydays")).toBeInTheDocument();
    expect(screen.getAllByText(/starting figure/)).toHaveLength(2);
    expect(screen.queryByText("Rent is at risk.")).toBeNull();
  });

  it("warns when an expected payment is late", async () => {
    vi.setSystemTime(new Date("2026-12-21T10:00:00"));
    renderTab();
    expect(await screen.findByText("Rent is at risk.")).toBeInTheDocument();
    expect(
      screen.getByText(/West Africa Wander \(GH₵ 8,000.00\) was due 20 Dec 2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("GH₵ 5,400.00 from each payday if it doesn't come."),
    ).toBeInTheDocument();
  });

  it("asks for a renewal date when the rent fund has none", async () => {
    list.mockResolvedValue(
      ledger({ funds: [fund("rent", "Rent", "rent", { targetMinor: 1080000 })] }),
    );
    renderTab();
    expect(
      await screen.findByText("Give the rent fund a target and a renewal date in Funds."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Rent top-up", { selector: "p" })).toBeNull();
  });

  it("changing a line saves that month's override, and Back to suggested clears it", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Change Upkeep" }));
    const field = screen.getByLabelText(/Upkeep this payday/);
    expect(field).toHaveFocus();
    await userEvent.clear(field);
    await userEvent.type(field, "2000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(savePlanMonth).toHaveBeenCalledWith(
        { month: "2026-12", overrides: { upkeepMinor: 200000 } },
        '"v1"',
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change Upkeep" })).toHaveFocus(),
    );

    list.mockResolvedValue(
      ledger({
        plans: [
          {
            ...stamp,
            id: "plan-2026-12",
            kind: "plan",
            month: "2026-12",
            overrides: { upkeepMinor: 200000 },
          },
        ],
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await amountOf("Upkeep")).toBe("GH₵ 2,000.00");
    expect(await amountOf("Short-term")).toBe("GH₵ 500.00");

    await userEvent.click(screen.getByRole("button", { name: "Change Upkeep" }));
    await userEvent.click(screen.getByRole("button", { name: "Back to suggested" }));
    await waitFor(() =>
      expect(savePlanMonth).toHaveBeenLastCalledWith({ month: "2026-12", overrides: {} }, '"v1"'),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change Upkeep" })).toHaveFocus(),
    );
  });

  it("plans the next month's payday once this month's has passed", async () => {
    vi.setSystemTime(new Date("2026-12-26T10:00:00"));
    renderTab();
    expect(await screen.findByRole("heading", { name: "Payday · 25 Jan" })).toBeInTheDocument();
  });

  it("opens the settings with the saved values and returns focus on Cancel", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Plan settings" }));
    expect(screen.getByLabelText(/Take-home salary/)).toHaveValue("6000");
    expect(screen.getByLabelText(/Take-home salary/)).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Plan settings" })).toHaveFocus(),
    );
  });
});
