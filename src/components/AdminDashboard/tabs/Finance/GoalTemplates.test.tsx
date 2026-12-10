import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, FundInput } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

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

  it("goes back to an empty form when you choose Blank", async () => {
    await openNewFund();
    await userEvent.click(within(startFrom()).getByRole("button", { name: "House" }));
    await userEvent.click(within(startFrom()).getByRole("button", { name: "Blank" }));
    expect(within(form()).getByRole("textbox", { name: "Name" })).toHaveValue("");
    expect(within(form()).queryByDisplayValue("Land")).not.toBeInTheDocument();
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
