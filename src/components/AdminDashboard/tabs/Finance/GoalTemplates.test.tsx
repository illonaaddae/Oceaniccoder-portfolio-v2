import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, FundInput } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";
import { GOAL_TEMPLATES } from "@/utils/finance/goalTemplates";

const list = vi.fn();
const saveFund = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    saveFund: (f: unknown, version: unknown) => saveFund(f, version),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const empty: FinanceData = {
  funds: [],
  txns: [],
  budgets: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  bills: [],
};

async function openNewFund() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
  await userEvent.click(screen.getByRole("button", { name: "New fund" }));
}

const startFrom = () => screen.getByRole("group", { name: "Start from" });
const form = () => screen.getByRole("form", { name: "New fund" });

describe("New fund templates", () => {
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
    list.mockReset().mockResolvedValue(empty);
    saveFund.mockReset().mockResolvedValue({});
  });

  it("offers Blank, House and Car, with Blank chosen and the form as before", async () => {
    await openNewFund();
    const choices = within(startFrom()).getAllByRole("button");
    expect(choices.map((b) => b.textContent)).toEqual(["Blank", "House", "Car"]);
    expect(choices.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    for (const b of choices) expect(b.className).toMatch(/\bmin-h-11\b/);
    expect(within(form()).getByRole("textbox", { name: "Name" })).toHaveValue("");
  });

  it("fills a house goal with its stages and empty amounts, and focuses its name", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    expect(within(startFrom()).getByRole("button", { name: "House" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const name = within(form()).getByRole("textbox", { name: "Name" });
    expect(name).toHaveValue("House");
    expect(name).toHaveFocus();
    expect(within(form()).getByRole("textbox", { name: "Yearly inflation (%)" })).toHaveValue(
      "9.7",
    );
    expect(
      (within(form()).getByRole("textbox", { name: "Notes" }) as HTMLInputElement).value,
    ).toMatch(/no official house price index/);
    expect(within(form()).getByDisplayValue("Land")).toBeInTheDocument();
    expect(within(form()).getByDisplayValue("Roofing")).toBeInTheDocument();
  });

  it("saves the template as a purchase goal once you press Save", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Car" }));
    expect(saveFund).not.toHaveBeenCalled();
    await userEvent.click(within(form()).getByRole("button", { name: /^Save/ }));
    expect(saveFund).toHaveBeenCalledTimes(1);
    const input = saveFund.mock.calls[0][0] as FundInput;
    expect(input).toMatchObject({ name: "Car", group: "goal", inflationPct: 14.4, priority: 2 });
    expect(input.items[0]).toMatchObject({ name: "Car price", budgetMinor: 0 });
    expect(input.items.length).toBeGreaterThan(3);
  });

  it("fills every house stage and car cost, all with empty amounts and no date", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    await userEvent.click(within(form()).getByRole("button", { name: /^Save/ }));
    const house = saveFund.mock.calls[0][0] as FundInput;
    expect(house.items.map((i) => i.name)).toEqual(GOAL_TEMPLATES[0].items);
    expect(house.items.every((i) => i.budgetMinor === 0)).toBe(true);
    expect(house.targetDate).toBe("");
  });

  it("tells a screen reader which template it applied", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Car" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Car template applied: 6 costs, 14.4% inflation. Amounts are empty.",
    );
  });

  it("asks before replacing what you typed, and keeps it if you say no", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    const name = within(form()).getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Plot at Kasoa");
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Car" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Replace what you've typed?");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(within(form()).getByRole("textbox", { name: "Name" })).toHaveValue("Plot at Kasoa");
    expect(within(startFrom()).getByRole("button", { name: "House" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("replaces what you typed once you agree", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    await userEvent.type(within(form()).getByRole("textbox", { name: "Notes" }), " mine");
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Car" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Replace" }));
    await waitFor(() =>
      expect(within(form()).getByRole("textbox", { name: "Name" })).toHaveValue("Car"),
    );
    expect(within(form()).getByRole("textbox", { name: "Yearly inflation (%)" })).toHaveValue(
      "14.4",
    );
    expect(within(form()).queryByDisplayValue("Land")).not.toBeInTheDocument();
  });

  it("goes back to an empty form when you choose Blank", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Blank" }));
    expect(within(form()).getByRole("textbox", { name: "Name" })).toHaveValue("");
    expect(within(form()).queryByDisplayValue("Land")).not.toBeInTheDocument();
    expect(within(form()).getByRole("textbox", { name: "Yearly inflation (%)" })).toHaveValue("");
    expect(within(form()).getByRole("textbox", { name: "Notes" })).toHaveValue("");
    expect(within(startFrom()).getByRole("button", { name: "Blank" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("doesn't offer templates when editing a fund", async () => {
    list.mockResolvedValue({
      ...empty,
      funds: [
        {
          scope: "me",
          createdAt: "2026-11-01",
          updatedAt: "2026-11-01",
          id: "car",
          kind: "fund",
          name: "Car",
          group: "goal",
          targetMinor: 0,
          targetDate: "",
          monthlyMinor: 0,
          institution: "",
          notes: "",
          archived: false,
          sort: 0,
          items: [],
        },
      ],
    });
    render(
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Funds" }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit Car" }));
    expect(screen.queryByRole("group", { name: "Start from" })).not.toBeInTheDocument();
  });
});
