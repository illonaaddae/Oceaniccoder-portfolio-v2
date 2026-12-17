import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Fund, FundInput, Institution } from "@/types/finance";
import { FundForm } from "./FundForm";

const goal: Fund = {
  scope: "me",
  createdAt: "2026-11-01",
  updatedAt: "2026-11-01",
  id: "house",
  kind: "fund",
  name: "House",
  group: "goal",
  targetMinor: 1000000,
  targetDate: "2028-12-06",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
};

function renderForm(fund?: Fund) {
  const onSave = vi.fn(async (_input: FundInput) => {});
  render(<FundForm fund={fund} onSave={onSave} onCancel={() => {}} />);
  return { onSave };
}

describe("FundForm goal priority and inflation", () => {
  it("saves a goal's priority and yearly inflation", async () => {
    const { onSave } = renderForm(goal);
    await userEvent.click(screen.getByRole("combobox", { name: /Priority/ }));
    await userEvent.click(screen.getByRole("option", { name: /High/ }));
    await userEvent.type(screen.getByLabelText(/Yearly inflation/), "5.4");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ priority: 1, inflationPct: 5.4 }),
    );
  });

  it("keeps a goal's saved priority and inflation when nothing changes", async () => {
    const { onSave } = renderForm({ ...goal, priority: 3, inflationPct: 9.7 });
    expect(screen.getByLabelText(/Yearly inflation/)).toHaveValue("9.7");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ priority: 3, inflationPct: 9.7 }),
    );
  });

  it("cites where the inflation figures come from", () => {
    renderForm(goal);
    expect(screen.getByText(/5\.4%.*November 2026.*Ghana Statistical Service/)).toBeInTheDocument();
  });

  it("refuses inflation it can't use, and says why", async () => {
    const { onSave } = renderForm(goal);
    await userEvent.type(screen.getByLabelText(/Yearly inflation/), "40");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/0 to 30/);
    const field = screen.getByLabelText(/Yearly inflation/);
    expect(field).toHaveFocus();
    // The reason is read with the field, which is marked invalid.
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/0 to 30.*use a dot/);
    // Fixing it clears the message.
    await userEvent.clear(field);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["30", 30],
    ["0.1", 0.1],
    ["", 0],
  ])("saves inflation typed as %j", async (typed, saved) => {
    const { onSave } = renderForm(goal);
    if (typed) await userEvent.type(screen.getByLabelText(/Yearly inflation/), typed);
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ inflationPct: saved }));
  });

  it.each(["30.1", "5.45", "5,4", "abc", "-1"])("refuses inflation typed as %j", async (typed) => {
    const { onSave } = renderForm(goal);
    await userEvent.type(screen.getByLabelText(/Yearly inflation/), typed);
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("starts a new goal at normal priority", async () => {
    const { onSave } = renderForm();
    await userEvent.type(screen.getByLabelText(/^Name/), "Car");
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ priority: 2, inflationPct: 0 }));
  });

  it("sends no priority or inflation for other funds", async () => {
    const { onSave } = renderForm({ ...goal, group: "wealth" });
    await userEvent.click(screen.getByRole("button", { name: "Save fund" }));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("priority");
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("inflationPct");
  });

  it("asks only goals for a priority and inflation", () => {
    renderForm({ ...goal, group: "wealth" });
    expect(screen.queryByRole("combobox", { name: /Priority/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Yearly inflation/)).not.toBeInTheDocument();
  });
});

describe("New fund suggestions", () => {
  const bank = (id: string, name: string): Institution => ({
    id,
    name,
    regulator: "BoG",
    kinds: ["fixed_deposit"],
    url: `https://${id}.example/`,
    listUrl: "https://www.bog.gov.gh/list",
    checkedOn: "2026-12-08",
  });
  const bankA = bank("bog-a", "Bank A");
  const bankB = bank("bog-b", "Bank B");

  function renderNew(group?: Fund["group"]) {
    const onSave = vi.fn(async (_input: FundInput) => {});
    render(
      <FundForm
        group={group}
        institutions={[bankA, bankB]}
        myBanks={[bankB]}
        onSave={onSave}
        onCancel={() => {}}
      />,
    );
    return { onSave };
  }
  const name = () => screen.getByLabelText(/^Name/) as HTMLInputElement;
  async function chooseKind(label: string) {
    await userEvent.click(screen.getByRole("combobox", { name: /^Kind/ }));
    await userEvent.click(screen.getByRole("option", { name: label }));
  }
  const itemNames = () =>
    screen.queryAllByLabelText(/^Item \d+$/).map((el) => (el as HTMLInputElement).value);
  const save = () => userEvent.click(screen.getByRole("button", { name: "Save fund" }));

  afterEach(() => vi.restoreAllMocks());

  it("fills the name from Kind, and says so", async () => {
    renderNew();
    await chooseKind("Emergency fund");
    expect(name().value).toBe("Emergency fund");
    expect(screen.getByRole("status")).toHaveTextContent("Name set to Emergency fund.");
    await chooseKind("Rent");
    expect(name().value).toBe("Rent");
  });

  it("keeps a typed name when Kind changes", async () => {
    renderNew();
    await userEvent.type(name(), "Rainy day");
    await chooseKind("Rent");
    expect(name().value).toBe("Rainy day");
  });

  it("offers Start from only for a new purchase goal", async () => {
    renderNew();
    expect(screen.getByRole("group", { name: "Start from" })).toBeVisible();
    await chooseKind("Rent");
    expect(screen.queryByRole("group", { name: "Start from" })).toBeNull();
  });

  it("shows no suggestions when editing", () => {
    renderForm(goal);
    expect(screen.queryByRole("group", { name: "Start from" })).toBeNull();
    expect(screen.getByLabelText("Held at")).toHaveRole("textbox");
  });

  it("Laptop fills the name only", async () => {
    renderNew();
    const laptop = screen.getByRole("button", { name: "Laptop" });
    await userEvent.click(laptop);
    expect(name().value).toBe("Laptop");
    expect(laptop).toHaveAttribute("aria-pressed", "true");
    expect(itemNames()).toEqual([]);
    expect(laptop).toHaveFocus();
  });

  it("Car fills the name, inflation, a note and six empty costs", async () => {
    const { onSave } = renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Car" }));
    expect(name().value).toBe("Car");
    expect(screen.getByLabelText(/Yearly inflation/)).toHaveValue("14.4");
    expect((screen.getByLabelText("Notes") as HTMLInputElement).value).toContain("transport");
    expect(itemNames()).toHaveLength(6);
    expect(itemNames()[0]).toBe("Car price");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Car: 6 costs, 14.4% inflation. Amounts are empty.",
    );
    await save();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Car", inflationPct: 14.4 }),
    );
  });

  it("asks before a pick replaces typed details, and keeps them on Keep editing", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Car" }));
    await userEvent.type(screen.getByLabelText("Notes"), " Mine.");
    await userEvent.click(screen.getByRole("button", { name: "House" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith("Replace what you've typed?"));
    expect(itemNames()).toHaveLength(6);
    expect((screen.getByLabelText("Notes") as HTMLInputElement).value).toContain("Mine.");
    expect(screen.getByRole("button", { name: "Car" })).toHaveAttribute("aria-pressed", "true");
  });

  it("replaces them on Replace", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderNew();
    await userEvent.type(name(), "Dream");
    await userEvent.click(screen.getByRole("button", { name: "House" }));
    await waitFor(() => expect(name().value).toBe("House"));
    expect(itemNames()).toHaveLength(10);
  });

  it("Held at lists her banks first", async () => {
    const { onSave } = renderNew();
    await userEvent.type(name(), "Laptop");
    await userEvent.click(screen.getByRole("combobox", { name: /^Held at/ }));
    expect(screen.getAllByRole("option")[0]).toHaveAccessibleName("Bank B");
    await userEvent.click(screen.getByRole("option", { name: "Bank B" }));
    await save();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ institution: "Bank B" }));
  });

  it.each([
    ["Susu", "Susu"],
    ["", ""],
  ])("saves %j typed under Somewhere else as %j", async (typed, saved) => {
    const { onSave } = renderNew();
    await userEvent.type(name(), "Laptop");
    await userEvent.click(screen.getByRole("combobox", { name: /^Held at/ }));
    await userEvent.click(screen.getByRole("option", { name: "Somewhere else" }));
    if (typed) await userEvent.type(screen.getByLabelText("Place name"), typed);
    await save();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ institution: saved }));
  });

  it("drops an untouched pick's costs when Kind changes, and doesn't ask after a round trip", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onSave } = renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Car" }));
    await chooseKind("Rent");
    expect(name().value).toBe("Rent");
    expect(itemNames()).toEqual([]);
    expect(screen.getByLabelText("Notes")).toHaveValue("");
    await chooseKind("Purchase goal");
    await userEvent.click(screen.getByRole("button", { name: "Phone" }));
    await waitFor(() => expect(name().value).toBe("Phone"));
    expect(confirm).not.toHaveBeenCalled();
    await chooseKind("Rent");
    await save();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ group: "rent", items: [], notes: "" }),
    );
  });

  it("keeps her edits to a pick's costs when Kind changes, and drops the untouched note", async () => {
    renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Car" }));
    await userEvent.type(screen.getByLabelText("Item 1"), " (used)");
    await chooseKind("Rent");
    expect(itemNames()).toHaveLength(6);
    expect(itemNames()[0]).toBe("Car price (used)");
    expect(screen.getByLabelText("Notes")).toHaveValue("");
  });

  it("moves to Place name when Somewhere else is chosen", async () => {
    renderNew();
    await userEvent.click(screen.getByRole("combobox", { name: /^Held at/ }));
    await userEvent.click(screen.getByRole("option", { name: "Somewhere else" }));
    await waitFor(() => expect(screen.getByLabelText("Place name")).toHaveFocus());
  });

  it("keeps a typed name even when it matches a kind's name", async () => {
    renderNew();
    await userEvent.type(name(), "Rent");
    await chooseKind("Rent");
    await chooseKind("Emergency fund");
    expect(name().value).toBe("Rent");
  });

  it("drops a pick's untouched note and costs on a Kind change even after inflation was edited", async () => {
    renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Car" }));
    const inflation = screen.getByLabelText(/Yearly inflation/);
    await userEvent.clear(inflation);
    await userEvent.type(inflation, "10");
    await chooseKind("Rent");
    expect(itemNames()).toEqual([]);
    expect(screen.getByLabelText("Notes")).toHaveValue("");
  });

  it("asks before a pick replaces a name she typed", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderNew();
    await userEvent.click(screen.getByRole("button", { name: "Laptop" }));
    await userEvent.clear(name());
    await userEvent.type(name(), "MacBook");
    await userEvent.click(screen.getByRole("button", { name: "Phone" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(name().value).toBe("MacBook");
  });

  it("offers an institution name longer than 60 characters and saves it", async () => {
    const treasury = {
      ...bankA,
      id: "bog-treasury",
      name: "Government of Ghana Treasury bills and bonds (via Bank of Ghana)",
      kinds: ["tbill" as const],
    };
    const onSave = vi.fn(async (_input: FundInput) => {});
    render(<FundForm institutions={[treasury]} onSave={onSave} onCancel={() => {}} />);
    await userEvent.type(name(), "Bills");
    await userEvent.click(screen.getByRole("combobox", { name: /^Held at/ }));
    await userEvent.click(screen.getByRole("option", { name: treasury.name }));
    await save();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ institution: treasury.name }));
  });
});
