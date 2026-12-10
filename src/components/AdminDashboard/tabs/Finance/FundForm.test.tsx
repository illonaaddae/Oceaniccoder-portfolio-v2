import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Fund } from "@/types/finance";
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
  const onSave = vi.fn(async () => {});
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
    expect(screen.getByLabelText(/Yearly inflation/)).toHaveFocus();
  });

  it("asks only goals for a priority and inflation", () => {
    renderForm({ ...goal, group: "wealth" });
    expect(screen.queryByRole("combobox", { name: /Priority/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Yearly inflation/)).not.toBeInTheDocument();
  });
});
