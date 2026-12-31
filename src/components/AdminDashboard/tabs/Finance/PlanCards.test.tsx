import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Bill, ExpectedIncome, FinanceData, Fund, Profile, Txn } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const saveProfile = vi.fn();
const savePlanMonth = vi.fn();
const payRent = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    saveProfile: (p: unknown, version: unknown) => saveProfile(p, version),
    savePlanMonth: (p: unknown, version: unknown) => savePlanMonth(p, version),
    payRent: (p: unknown, version: unknown) => payRent(p, version),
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

const harbour = (fields: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  ...stamp,
  id: "wa",
  kind: "expected",
  source: "Harbour Tours",
  amountMinor: 750000,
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
    fund("rent", "Rent", "rent", { targetMinor: 1200000, targetDate: "2027-02-01" }),
    fund("emergency", "Emergency", "emergency"),
    fund("short", "Treasury bills", "wealth"),
    fund("long", "Unit trust", "wealth"),
  ],
  txns: [],
  budgets: [],
  moneyPlans: [],
  expected: [harbour()],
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

/** Opens Setup's plan settings. */
async function openSettings() {
  renderTab();
  await userEvent.click(await screen.findByRole("button", { name: "Setup" }));
  await userEvent.click(await screen.findByRole("button", { name: "Plan settings" }));
}

/** Opens the payday's split lines on Now. */
async function openSplit() {
  renderTab();
  await userEvent.click(await screen.findByRole("button", { name: "Change the split" }));
}

/** Opens Pots. */
async function openPots() {
  renderTab();
  await userEvent.click(await screen.findByRole("button", { name: "Pots" }));
}

/** Opens a pot's drawer from its tile on Pots. */
async function openPot(name: string) {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.getByRole("dialog", { name });
}

/** Opens the Rent pot, where the rent renewal card lives. */
async function openRent() {
  await openPots();
  return openPot("Rent");
}

/** The amount shown on a plan line. */
async function amountOf(label: string) {
  const name = await screen.findByText(label, { selector: "p" });
  return within(name.closest("li")!).getByText(/^GH₵/).textContent;
}

describe("the payday plan", () => {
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
    payRent.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Now is the first view and shows this payday", async () => {
    renderTab();
    const pills = await screen.findAllByRole("button", { pressed: true });
    expect(pills.map((p) => p.textContent)).toContain("Now");
    expect(await screen.findByRole("heading", { name: "Payday · 25 Dec" })).toBeInTheDocument();
  });

  it("asks to set up the plan when there is no profile", async () => {
    list.mockResolvedValue(
      ledger({ profile: null, funds: [fund("rent", "Rent", "rent", { targetMinor: 1200000 })] }),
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

  it("with no funds yet, setup has no fund dropdowns and creates the funds the plan needs", async () => {
    list.mockResolvedValue(ledger({ profile: null, funds: [], expected: [] }));
    renderTab();
    await screen.findByRole("heading", { name: "Set up your payday plan" });
    expect(screen.queryByRole("combobox", { name: /Rent fund|pot/ })).not.toBeInTheDocument();
    expect(screen.getByText(/creates a Rent fund/)).toBeInTheDocument();
    expect(screen.getByText(/creates an Emergency fund/)).toBeInTheDocument();
    expect(screen.getByText(/creates a Short-term pot and a Long-term pot/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "6000");
    await userEvent.type(screen.getByLabelText(/Rent for the year/), "12000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      rentFundId: "",
      shortTermFundId: "",
      longTermFundId: "",
      newFunds: {
        rent: { name: "Rent", targetMinor: 1200000, targetDate: "" },
        emergency: { name: "Emergency fund" },
        shortTerm: { name: "Short-term pot" },
        longTerm: { name: "Long-term pot" },
      },
    });
  });

  it("offers the funds of the right kind, Create a new one, and Not used once set up", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("combobox", { name: /Rent fund/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Rent",
      "Create a new one",
      "Not used",
    ]);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("combobox", { name: /Short-term pot/ }));
    // Unit trust is the long-term pot, so the short-term pot doesn't offer it.
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Treasury bills",
      "Create a new one",
      "Not used",
    ]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByText(/creates an Emergency fund/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      rentFundId: "rent",
      shortTermFundId: "short",
      longTermFundId: "long",
    });
    expect(saveProfile.mock.calls[0][0].newFunds).toBeUndefined();
  });

  it("keeps an unlinked pot unlinked instead of creating one, and keeps the transport category", async () => {
    list.mockResolvedValue(
      ledger({ profile: { ...profile, shortTermFundId: "", transportCategory: "Trotro" } }),
    );
    await openSettings();
    expect(screen.getByRole("combobox", { name: /Short-term pot/ })).toHaveTextContent("Not used");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      shortTermFundId: "",
      longTermFundId: "long",
      transportCategory: "Trotro",
    });
    expect(saveProfile.mock.calls[0][0].newFunds).toBeUndefined();
  });

  it("keeps a slot linked to a fund of another kind when settings are saved", async () => {
    list.mockResolvedValue(
      ledger({
        profile: { ...profile, longTermFundId: "car" },
        funds: [...ledger().funds, fund("car", "Car savings", "goal")],
      }),
    );
    await openSettings();
    expect(screen.getByRole("combobox", { name: /Long-term pot/ })).toHaveTextContent(
      "Car savings",
    );
    // Only the pot already linked to it offers a fund of another kind.
    await userEvent.click(screen.getByRole("combobox", { name: /Short-term pot/ }));
    expect(screen.queryByRole("option", { name: "Car savings" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      rentFundId: "rent",
      longTermFundId: "car",
    });
  });

  it("leaves a saved plan's unused slots unused, even with no funds of their kind", async () => {
    list.mockResolvedValue(
      ledger({
        profile: { ...profile, rentFundId: "", shortTermFundId: "", longTermFundId: "" },
        funds: [fund("rent", "Rent", "rent"), fund("emergency", "Emergency", "emergency")],
      }),
    );
    await openSettings();
    expect(screen.getByRole("combobox", { name: /Rent fund/ })).toHaveTextContent("Not used");
    expect(screen.getByRole("combobox", { name: /Short-term pot/ })).toHaveTextContent("Not used");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      rentFundId: "",
      shortTermFundId: "",
      longTermFundId: "",
    });
    expect(saveProfile.mock.calls[0][0].newFunds).toBeUndefined();
  });

  it("asks for the rent and renewal when a new rent fund is chosen", async () => {
    await openSettings();
    expect(screen.queryByLabelText(/Rent for the year/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: /Rent fund/ }));
    await userEvent.click(screen.getByRole("option", { name: "Create a new one" }));
    await userEvent.type(screen.getByLabelText(/Rent for the year/), "12000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      rentFundId: "",
      newFunds: { rent: { name: "Rent", targetMinor: 1200000 } },
    });
  });

  it("never offers one fund for both pots, and frees a fund the other pot lets go", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("combobox", { name: /Long-term pot/ }));
    expect(screen.queryByRole("option", { name: "Treasury bills" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("combobox", { name: /Short-term pot/ }));
    await userEvent.click(screen.getByRole("option", { name: "Not used" }));
    await userEvent.click(screen.getByRole("combobox", { name: /Long-term pot/ }));
    await userEvent.click(screen.getByRole("option", { name: "Treasury bills" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({
      shortTermFundId: "",
      longTermFundId: "short",
    });
  });

  it("doesn't offer a pot the fund rent already uses", async () => {
    list.mockResolvedValue(
      ledger({ profile: { ...profile, rentFundId: "short", shortTermFundId: "" } }),
    );
    await openSettings();
    await userEvent.click(screen.getByRole("combobox", { name: /Short-term pot/ }));
    expect(screen.queryByRole("option", { name: "Treasury bills" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("combobox", { name: /Rent fund/ }));
    expect(screen.queryByRole("option", { name: "Unit trust" })).not.toBeInTheDocument();
  });

  it("asks for the year's rent before creating a Rent fund", async () => {
    list.mockResolvedValue(ledger({ profile: null, funds: [], expected: [] }));
    renderTab();
    await screen.findByRole("heading", { name: "Set up your payday plan" });
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "6000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const field = screen.getByLabelText(/Rent for the year/);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/Enter the year's rent, like 12000\./);
    expect(field).toHaveFocus();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("keeps the transport category out of the form and the shares under More settings", async () => {
    await openSettings();
    expect(screen.queryByLabelText(/Spending category for transport/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Savings share/)).not.toBeVisible();
    await userEvent.click(screen.getByText("More settings"));
    expect(screen.getByLabelText(/Savings share/)).toBeVisible();
  });

  it("sets the client money share to the Emergency fund under More settings", async () => {
    await openSettings();
    await userEvent.click(screen.getByText("More settings"));
    const share = screen.getByLabelText(/^Client money: share to the Emergency fund \(%\)/);
    expect(share).toHaveValue("50");
    expect(
      screen.getByText(
        "Client money not pointed at a fund fills rent first, then this share goes to the Emergency fund until it's full, and the rest to investing.",
      ),
    ).toBeInTheDocument();
    await userEvent.clear(share);
    await userEvent.type(share, "30");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0]).toMatchObject({ clientEmergencySharePct: 30 });
  });

  it("refuses a client money share over 100", async () => {
    await openSettings();
    await userEvent.click(screen.getByText("More settings"));
    const share = screen.getByLabelText(/^Client money: share to the Emergency fund/);
    await userEvent.clear(share);
    await userEvent.type(share, "101");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(share).toHaveFocus();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("opens More settings to show a wrong share", async () => {
    await openSettings();
    await userEvent.click(screen.getByText("More settings"));
    const share = screen.getByLabelText(/Savings share/);
    await userEvent.clear(share);
    await userEvent.type(share, "200");
    await userEvent.click(screen.getByText("More settings"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(share).toBeVisible();
    expect(share).toHaveFocus();
    expect(saveProfile).not.toHaveBeenCalled();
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
    await openSplit();
    expect(await amountOf("Rent top-up")).toBe("GH₵ 2,250.00");
    expect(await amountOf("Transport")).toBe("GH₵ 400.00");
    expect(await amountOf("Upkeep")).toBe("GH₵ 1,200.00");
    expect(await amountOf("Savings")).toBe("GH₵ 1,200.00");
    expect(await amountOf("Short-term")).toBe("GH₵ 475.00");
    expect(await amountOf("Long-term")).toBe("GH₵ 475.00");
    expect(screen.getAllByText(/starting figure/)).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Pots" }));
    await openPot("Rent");
    expect(
      await screen.findByText("GH₵ 2,250.00 from each of the next 2 paydays"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Rent is at risk.")).toBeNull();
  });

  it("warns when an expected payment is late", async () => {
    vi.setSystemTime(new Date("2026-12-21T10:00:00"));
    await openRent();
    expect(await screen.findByText("Rent is at risk.")).toBeInTheDocument();
    expect(
      screen.getByText(/Harbour Tours \(GH₵ 7,500.00\) was due 20 Dec 2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("GH₵ 6,000.00 from each payday if it doesn't come."),
    ).toBeInTheDocument();
  });

  it("asks for a renewal date when the rent fund has none", async () => {
    list.mockResolvedValue(
      ledger({ funds: [fund("rent", "Rent", "rent", { targetMinor: 1200000 })] }),
    );
    await openRent();
    expect(
      await screen.findByText("Give the rent fund a target and a renewal date below."),
    ).toBeInTheDocument();
  });

  it("changing a line saves that month's override, and Back to suggested clears it", async () => {
    await openSplit();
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
    expect(await amountOf("Short-term")).toBe("GH₵ 75.00");

    await userEvent.click(screen.getByRole("button", { name: "Change Upkeep" }));
    await userEvent.click(screen.getByRole("button", { name: "Back to suggested" }));
    await waitFor(() =>
      expect(savePlanMonth).toHaveBeenLastCalledWith({ month: "2026-12", overrides: {} }, '"v1"'),
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Change Upkeep" })).toHaveFocus(),
    );
  });

  it("keeps a passed payday that isn't recorded on screen for a while", async () => {
    vi.setSystemTime(new Date("2026-12-26T10:00:00"));
    renderTab();
    const card = await screen.findByRole("region", { name: "Payday · 25 Dec" });
    expect(within(card).getByText("Not recorded")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "I got paid" })).toBeInTheDocument();
  });

  it("plans the next month's payday once this month's is well past", async () => {
    vi.setSystemTime(new Date("2027-01-05T10:00:00"));
    renderTab();
    expect(await screen.findByRole("heading", { name: "Payday · 25 Jan" })).toBeInTheDocument();
  });

  it("opens the settings with the saved values and returns focus on Cancel", async () => {
    await openSettings();
    expect(screen.getByLabelText(/Take-home salary/)).toHaveValue("6000");
    expect(screen.getByLabelText(/Take-home salary/)).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Plan settings" })).toHaveFocus(),
    );
  });

  describe("Plan settings drawer", () => {
    it("opens in a side drawer, with the payday plan still on the page behind it", async () => {
      await openSettings();
      const drawer = screen.getByRole("dialog", { name: "Plan settings" });
      expect(within(drawer).getByLabelText(/Take-home salary/)).toHaveValue("6000");
      expect(drawer.querySelector("form")).toContainElement(
        within(drawer).getByLabelText(/Take-home salary/),
      );
      // The facts card stays where it was instead of turning into the form.
      expect(document.querySelector(".fin-facts")).toBeInTheDocument();
      expect(drawer.contains(document.querySelector(".fin-facts"))).toBe(false);
    });

    it("closes after a save and gives focus back to Plan settings", async () => {
      await openSettings();
      const drawer = screen.getByRole("dialog", { name: "Plan settings" });
      await userEvent.click(within(drawer).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(saveProfile).toHaveBeenCalled());
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Plan settings" })).not.toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Plan settings" })).toHaveFocus(),
      );
    });

    it("closes on Escape without saving", async () => {
      await openSettings();
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Plan settings" })).not.toBeInTheDocument(),
      );
      expect(saveProfile).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Plan settings" })).toHaveFocus(),
      );
    });

    it("shows a failed save's message in the pinned row beside Save, so it is in view", async () => {
      saveProfile.mockRejectedValueOnce(new Error("Someone else changed the plan."));
      await openSettings();
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Someone else changed the plan.");
      // The pinned row holds both, so the message can't be scrolled away from the button.
      const row = screen.getByRole("button", { name: "Save" }).parentElement!;
      expect(row).toHaveClass("fin-drawer-actions");
      expect(row).toContainElement(alert);
      expect(screen.getByRole("dialog", { name: "Plan settings" })).toBeInTheDocument();
    });

    it("gives focus back to Plan settings after a Safari click that focused nothing", async () => {
      renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "Setup" }));
      const opener = await screen.findByRole("button", { name: "Plan settings" });
      // Safari doesn't focus a button on a mouse click.
      (document.activeElement as HTMLElement | null)?.blur();
      opener.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await screen.findByRole("dialog", { name: "Plan settings" });
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(opener).toHaveFocus());
    });

    it("opens fresh each time, dropping changes that weren't saved", async () => {
      await openSettings();
      const field = screen.getByLabelText(/Take-home salary/);
      await userEvent.clear(field);
      await userEvent.type(field, "9999");
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await userEvent.click(await screen.findByRole("button", { name: "Plan settings" }));
      expect(screen.getByLabelText(/Take-home salary/)).toHaveValue("6000");
    });
  });

  it("doesn't move focus into the setup form on its own", async () => {
    list.mockResolvedValue(ledger({ profile: null }));
    renderTab();
    await screen.findByRole("heading", { name: "Set up your payday plan" });
    expect(screen.getByLabelText(/Take-home salary/)).not.toHaveFocus();
  });

  it("moves focus to the plan after the first save", async () => {
    list.mockResolvedValueOnce(ledger({ profile: null })).mockResolvedValue(ledger());
    renderTab();
    await screen.findByRole("heading", { name: "Set up your payday plan" });
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "6000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("heading", { name: "Payday · 25 Dec" });
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector("[data-finance-view]")),
    );
  });

  it("ties a wrong amount's message to its field", async () => {
    await openSplit();
    await userEvent.click(await screen.findByRole("button", { name: "Change Upkeep" }));
    const field = screen.getByLabelText(/Upkeep this payday/);
    await userEvent.clear(field);
    await userEvent.type(field, "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/Amounts must be numbers/);
    expect(field).toHaveFocus();
    expect(savePlanMonth).not.toHaveBeenCalled();
  });

  it("ties a wrong settings value to its field", async () => {
    await openSettings();
    const transport = screen.getByLabelText(/Transport a month/);
    await userEvent.clear(transport);
    await userEvent.type(transport, "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(transport).toHaveAttribute("aria-invalid", "true");
    expect(transport).toHaveAccessibleDescription(/Amounts must be numbers/);
    expect(transport).toHaveFocus();
  });

  it("keeps a failed change open with the server's message", async () => {
    savePlanMonth.mockRejectedValue(new Error("This changed since you opened it."));
    await openSplit();
    await userEvent.click(await screen.findByRole("button", { name: "Change Upkeep" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("This changed since you opened it.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Upkeep this payday/)).toBeInTheDocument();
  });

  it("Back to suggested keeps the month's other changes", async () => {
    list.mockResolvedValue(
      ledger({
        plans: [
          {
            ...stamp,
            id: "plan-2026-12",
            kind: "plan",
            month: "2026-12",
            overrides: { upkeepMinor: 100000, transportMinor: 30000 },
          },
        ],
      }),
    );
    await openSplit();
    await userEvent.click(await screen.findByRole("button", { name: "Change Upkeep" }));
    await userEvent.click(screen.getByRole("button", { name: "Back to suggested" }));
    await waitFor(() =>
      expect(savePlanMonth).toHaveBeenCalledWith(
        { month: "2026-12", overrides: { transportMinor: 30000 } },
        '"v1"',
      ),
    );
  });

  it("shows how short the salary is, and which line was cut", async () => {
    list.mockResolvedValue(
      ledger({ profile: { ...profile, salaries: [{ from: "2026-12", amountMinor: 335000 }] } }),
    );
    await openSplit();
    expect(
      await screen.findByText("This salary is GH₵ 500.00 short of rent, transport and upkeep."),
    ).toBeInTheDocument();
    expect(screen.getByText(/cut from GH₵ 1,200.00 to fit the salary/)).toBeInTheDocument();
  });

  it("asks for a target, not a new date, when only the target is missing", async () => {
    list.mockResolvedValue(
      ledger({ funds: [fund("rent", "Rent", "rent", { targetDate: "2027-02-01" })] }),
    );
    await openRent();
    expect(
      await screen.findByText("Give the rent fund a target and a renewal date below."),
    ).toBeInTheDocument();
  });

  it("corrects the latest salary's start month instead of adding another", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Salary from previous month" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0].salaries).toEqual([
      { from: "2026-11", amountMinor: 600000 },
    ]);
  });

  it("adds a new salary and keeps the old one for earlier months", async () => {
    list.mockResolvedValue(
      ledger({ profile: { ...profile, salaries: [{ from: "2026-06", amountMinor: 600000 }] } }),
    );
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Add a new salary" }));
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "7000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0].salaries).toEqual([
      { from: "2026-06", amountMinor: 600000 },
      { from: "2026-12", amountMinor: 700000 },
    ]);
  });

  it("removes an earlier salary", async () => {
    list.mockResolvedValue(
      ledger({
        profile: {
          ...profile,
          salaries: [
            { from: "2026-06", amountMinor: 500000 },
            { from: "2026-12", amountMinor: 600000 },
          ],
        },
      }),
    );
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Remove the salary from Jun 2026" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0].salaries).toEqual([
      { from: "2026-12", amountMinor: 600000 },
    ]);
  });

  it("starts a new salary after the latest one, so it can't replace it", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Add a new salary" }));
    await userEvent.type(screen.getByLabelText(/Take-home salary/), "7000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveProfile).toHaveBeenCalled());
    expect(saveProfile.mock.calls[0][0].salaries).toEqual([
      { from: "2026-12", amountMinor: 600000 },
      { from: "2027-01", amountMinor: 700000 },
    ]);
  });

  it("refuses a salary month that already has a salary", async () => {
    list.mockResolvedValue(
      ledger({
        profile: {
          ...profile,
          salaries: [
            { from: "2026-11", amountMinor: 500000 },
            { from: "2026-12", amountMinor: 600000 },
          ],
        },
      }),
    );
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Salary from previous month" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nov 2026 already has a salary");
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("won't add a salary twice without a new amount", async () => {
    await openSettings();
    await userEvent.click(screen.getByRole("button", { name: "Add a new salary" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a new salary" }));
    expect(screen.getAllByRole("button", { name: /^Remove the salary/ })).toHaveLength(1);
    expect(screen.getByLabelText(/Take-home salary/)).toHaveAttribute("aria-invalid", "true");
  });

  it("opens a cut line's form on the amount that was set, not the cut one", async () => {
    list.mockResolvedValue(
      ledger({
        profile: { ...profile, salaries: [{ from: "2026-12", amountMinor: 250000 }] },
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
    await openSplit();
    await userEvent.click(await screen.findByRole("button", { name: "Change Upkeep" }));
    expect(screen.getByLabelText(/Upkeep this payday/)).toHaveValue("2000");
  });

  it("warns when this payday's rent line is below what rent needs", async () => {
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
    await openRent();
    expect(await screen.findByText("Rent is at risk.")).toBeInTheDocument();
    expect(
      screen.getByText("This payday's rent top-up is GH₵ 1,250.00 less than rent needs."),
    ).toBeInTheDocument();
  });

  it("after the last payday, says what is needed now if late money doesn't come", async () => {
    vi.setSystemTime(new Date("2027-02-01T10:00:00"));
    list.mockResolvedValue(
      ledger({
        txns: [
          {
            ...stamp,
            id: "o",
            kind: "txn",
            type: "opening",
            date: "2026-11-01",
            amountMinor: 450000,
            fundId: "rent",
            toFundId: "",
            category: "",
            note: "",
          },
        ],
      }),
    );
    await openPots();
    // The tile doesn't call it covered while that rests on late money.
    const chips = await screen.findByRole("list", { name: "Rent status" });
    expect(within(chips).getByText("At risk")).toBeInTheDocument();
    expect(within(chips).queryByText("Covered")).toBeNull();
    await openPot("Rent");
    expect(await screen.findByText("Covered if the late money arrives.")).toBeInTheDocument();
    expect(screen.queryByText("Rent is covered.")).toBeNull();
    expect(screen.getByText("GH₵ 7,500.00 is needed now if it doesn't come.")).toBeInTheDocument();
  });

  describe("Record rent paid", () => {
    const rentFund = fund("rent", "Rent", "rent", {
      targetMinor: 1200000,
      targetDate: "2027-01-29",
    });
    const saved = {
      ...stamp,
      id: "o",
      kind: "txn" as const,
      type: "opening" as const,
      date: "2026-11-01",
      amountMinor: 1200000,
      fundId: "rent",
      toFundId: "",
      category: "",
      note: "",
    };
    const withRent = (fields: Partial<FinanceData> = {}) =>
      ledger({
        funds: [rentFund, ...ledger().funds.slice(1)],
        txns: [saved],
        expected: [],
        ...fields,
      });

    async function openForm() {
      await openRent();
      const card = (await screen.findByRole("heading", { name: "Rent renewal" })).closest(
        "section",
      )!;
      await userEvent.click(
        within(card as HTMLElement).getByRole("button", { name: "Record rent paid" }),
      );
      return screen.getByRole("form", { name: "Record rent paid" });
    }

    beforeEach(() => {
      list.mockResolvedValue(withRent());
      payRent.mockResolvedValue({
        txn: {},
        fund: { ...rentFund, targetDate: "2028-01-29", targetMinor: 1320000 },
      });
    });

    it("fills in the payment and next year's rent", async () => {
      const form = await openForm();
      expect(within(form).getByLabelText(/^Paid from the Rent fund \(GH₵\)/)).toHaveValue("12000");
      expect(within(form).getByRole("button", { name: /^Paid on/ })).toHaveAccessibleName(
        "Paid on(required) Dec 6, 2026",
      );
      expect(within(form).getByLabelText(/^Next year's rent \(GH₵\)/)).toHaveValue("12000");
      expect(within(form).getByText("Rent can rise. Check the new amount.")).toBeInTheDocument();
    });

    it("pays no more than the fund holds by default", async () => {
      list.mockResolvedValue(withRent({ txns: [{ ...saved, amountMinor: 500000 }] }));
      const form = await openForm();
      expect(within(form).getByLabelText(/^Paid from the Rent fund/)).toHaveValue("5000");
    });

    it("records it and says when the next renewal is", async () => {
      const form = await openForm();
      const next = within(form).getByLabelText(/^Next year's rent/);
      await userEvent.clear(next);
      await userEvent.type(next, "13200");
      await userEvent.click(within(form).getByRole("button", { name: "Record it" }));
      await waitFor(() => expect(payRent).toHaveBeenCalled());
      expect(payRent.mock.calls[0][0]).toEqual({
        amountMinor: 1200000,
        date: "2026-12-06",
        nextTargetMinor: 1320000,
        expectedUpdatedAt: "2026-11-01",
      });
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Rent recorded. Next renewal 29 Jan 2028.",
        ),
      );
    });

    it("refuses no rent for next year and sends nothing", async () => {
      const form = await openForm();
      const next = within(form).getByLabelText(/^Next year's rent/);
      await userEvent.clear(next);
      await userEvent.type(next, "0");
      await userEvent.click(within(form).getByRole("button", { name: "Record it" }));
      expect(within(form).getByRole("alert")).toHaveTextContent("Enter next year's rent.");
      expect(next).toHaveFocus();
      expect(payRent).not.toHaveBeenCalled();
    });

    it("returns focus to Record rent paid after recording overdue rent", async () => {
      vi.setSystemTime(new Date("2027-02-03T10:00:00"));
      list.mockResolvedValueOnce(withRent()).mockResolvedValue(
        withRent({
          funds: [{ ...rentFund, targetDate: "2028-01-29" }, ...ledger().funds.slice(1)],
          txns: [],
        }),
      );
      await openRent();
      await userEvent.click(await screen.findByRole("button", { name: "Record rent paid" }));
      const form = screen.getByRole("form", { name: "Record rent paid" });
      await userEvent.click(within(form).getByRole("button", { name: "Record it" }));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Record rent paid" })).toHaveFocus(),
      );
    });

    it("ties a refusal to its field", async () => {
      const form = await openForm();
      const next = within(form).getByLabelText(/^Next year's rent/);
      await userEvent.clear(next);
      await userEvent.type(next, "0");
      await userEvent.click(within(form).getByRole("button", { name: "Record it" }));
      expect(next).toHaveAttribute("aria-invalid", "true");
      expect(next).toHaveAccessibleDescription(/Enter next year's rent\./);
    });

    it("once the renewal date has passed, asks for it to be recorded, dated that day", async () => {
      vi.setSystemTime(new Date("2027-02-03T10:00:00"));
      await openRent();
      expect(
        await screen.findByText("Rent was due on 29 Jan 2027. Record it as paid."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Set the next one on the rent fund/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Record rent paid" }));
      const form = screen.getByRole("form", { name: "Record rent paid" });
      expect(within(form).getByRole("button", { name: /^Paid on/ })).toHaveAccessibleName(
        "Paid on(required) Jan 29, 2027",
      );
    });
  });

  describe("bills, setting aside and the emergency fund", () => {
    const bill = (name: string, amountMinor: number): Bill => ({
      ...stamp,
      id: name,
      kind: "bill",
      name,
      type: "fixed",
      amountMinor,
      dueDay: 5,
      category: name,
      archived: false,
    });
    const saved = (fundId: string, amountMinor: number): Txn => ({
      ...stamp,
      id: `o-${fundId}`,
      kind: "txn",
      type: "opening",
      date: "2026-11-01",
      amountMinor,
      fundId,
      toFundId: "",
      category: "",
      note: "",
    });

    it("puts the bills on their own line, which changes under Setup, not here", async () => {
      list.mockResolvedValue(ledger({ bills: [bill("Internet", 25000), bill("Water", 8000)] }));
      await openSplit();
      expect(await amountOf("Bills and utilities")).toBe("GH₵ 330.00");
      const row = screen.getByText("Bills and utilities", { selector: "p" }).closest("li")!;
      // Still on the starting figures: the starting upkeep shouldn't count the bills again.
      expect(
        within(row).getByText("2 bills, set under Setup · keep them out of starting upkeep"),
      ).toBeInTheDocument();
      expect(within(row).queryByRole("button", { name: /Change/ })).toBeNull();
    });

    it("lists what is set aside for each goal, and keeps the pots under Invest", async () => {
      const funds = [
        ...ledger().funds,
        fund("phone", "Phone", "goal", { targetMinor: 600000, targetDate: "2027-06-01" }),
        fund("house", "House", "goal", { monthlyMinor: 50000 }),
      ];
      list.mockResolvedValue(
        ledger({
          funds,
          profile: { ...profile, salaries: [{ from: "2026-12", amountMinor: 700000 }] },
        }),
      );
      await openSplit();
      const row = (await screen.findByText("Set aside", { selector: "p" })).closest("li")!;
      // The line's total comes first, then each goal's part.
      expect(within(row).getAllByText(/^GH₵/)[0]).toHaveTextContent("GH₵ 1,500.00");
      const parts = within(row).getAllByRole("listitem");
      expect(parts.map((p) => p.textContent)).toEqual(["PhoneGH₵ 1,000.00", "HouseGH₵ 500.00"]);
      const invest = screen.getByRole("heading", { name: "Invest" }).nextElementSibling!;
      expect(within(invest as HTMLElement).queryByText("Set aside")).toBeNull();
    });

    it("shows the emergency fund in months of costs, with the first month as a first step", async () => {
      list.mockResolvedValue(
        ledger({ bills: [bill("Internet", 50000)], txns: [saved("emergency", 155000)] }),
      );
      await openPots();
      await openPot("Emergency");
      const card = await screen.findByRole("region", { name: "Emergency cover" });
      // Rent 1,000 + bills 500 + transport 400 + upkeep 1,200 = GH₵ 3,100 a month.
      expect(within(card).getByText("0.5 months of costs covered")).toBeInTheDocument();
      expect(
        within(card).getByText("First step: 1 month (GH₵ 3,100.00). GH₵ 1,550.00 to go."),
      ).toBeInTheDocument();
      expect(
        within(card).getByText(
          "Your goal is 3 months: GH₵ 9,300.00. A month of rent, bills, transport and upkeep costs GH₵ 3,100.00.",
        ),
      ).toBeInTheDocument();
      expect(
        within(card).getByRole("progressbar", { name: "Emergency fund goal" }),
      ).toHaveAttribute("aria-valuenow", "17");
    });

    it("says when there is no emergency fund to count", async () => {
      const funds = ledger().funds.filter((f) => f.group !== "emergency");
      list.mockResolvedValue(ledger({ funds }));
      await openPots();
      const must = await screen.findByRole("region", { name: "Must-haves" });
      expect(
        within(must).getByText("No emergency fund yet. Once there is one, the plan saves into it."),
      ).toBeInTheDocument();
      expect(within(must).getByRole("button", { name: "New emergency fund" })).toBeVisible();
    });

    it("gives the shelves as many shared rows as the fullest shelf has tiles", async () => {
      // Wealth holds three; Must-haves two; Goals none, so one "None yet." line.
      list.mockResolvedValue(
        ledger({ funds: [...ledger().funds, fund("fd", "Fixed deposit", "wealth")] }),
      );
      await openPots();
      const shelves = (await screen.findByRole("region", { name: "Must-haves" })).parentElement;
      expect(shelves).toHaveStyle({ "--fin-pot-rows": "3", "--fin-rows": "4" });
    });

    it("counts the ask for an emergency fund as a tile when lining the shelves up", async () => {
      const funds = ledger().funds.filter((f) => f.group !== "emergency");
      list.mockResolvedValue(ledger({ funds: [...funds, fund("goal1", "Laptop", "goal")] }));
      await openPots();
      // Must-haves: Rent plus the ask, two; Wealth two; Goals one.
      const shelves = (await screen.findByRole("region", { name: "Must-haves" })).parentElement;
      expect(shelves).toHaveStyle({ "--fin-pot-rows": "2", "--fin-rows": "3" });
    });

    it("counts bills in the shortfall", async () => {
      const small = { ...profile, salaries: [{ from: "2026-12", amountMinor: 150000 }] };
      list.mockResolvedValue(ledger({ profile: small, bills: [bill("Internet", 30000)] }));
      await openSplit();
      expect(
        await screen.findByText(
          "This salary is GH₵ 2,650.00 short of rent, bills, transport and upkeep.",
        ),
      ).toBeInTheDocument();
    });
  });
});
