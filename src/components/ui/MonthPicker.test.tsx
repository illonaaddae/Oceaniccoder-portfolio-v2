import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MonthPicker } from "./MonthPicker";

function setup(value = "2026-11") {
  const onChange = vi.fn();
  render(<MonthPicker value={value} onChange={onChange} theme="dark" ariaLabel="Month" />);
  return onChange;
}

describe("MonthPicker", () => {
  it("shows the month in words", () => {
    setup();
    expect(screen.getByRole("button", { name: "Month" })).toHaveTextContent("November 2026");
  });

  it("steps one month with the arrows, across the year end", async () => {
    const onChange = setup("2026-12");
    await userEvent.click(screen.getByRole("button", { name: "Next month, Month" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01");
    await userEvent.click(screen.getByRole("button", { name: "Previous month, Month" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11");
  });

  it("gives the month and both arrows a 44px tap target at size sm", () => {
    render(
      <MonthPicker value="2026-11" onChange={vi.fn()} theme="light" ariaLabel="Month" size="sm" />,
    );
    for (const name of ["Month", "Next month, Month", "Previous month, Month"])
      expect(screen.getByRole("button", { name }).className).toMatch(/\bmin-h-11\b/);
    for (const name of ["Next month, Month", "Previous month, Month"])
      expect(screen.getByRole("button", { name }).className).toMatch(/\bmin-w-11\b/);
  });

  it("leaves the default size's arrows as they were", () => {
    setup();
    for (const name of ["Next month, Month", "Previous month, Month"])
      expect(screen.getByRole("button", { name }).className).not.toMatch(/\bmin-(h|w)-11\b/);
  });

  it("opens a year of months and picks one", async () => {
    const onChange = setup();
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "November 2026" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Next year" }));
    await userEvent.click(screen.getByRole("button", { name: "April 2027" }));
    expect(onChange).toHaveBeenCalledWith("2027-04");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves through months with the keyboard and closes on Escape", async () => {
    const onChange = setup();
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getByRole("button", { name: "November 2026" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "March 2027" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("2027-03");

    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Month" })).toHaveFocus();
  });

  it("reads the new month out after an arrow steps it, and not before", async () => {
    function Field() {
      const [value, setValue] = useState("2026-12");
      return <MonthPicker value={value} onChange={setValue} theme="light" ariaLabel="Month" />;
    }
    const { container } = render(<Field />);
    const live = container.querySelector("[aria-live='polite']")!;
    expect(live).toHaveTextContent(/^$/);
    await userEvent.click(screen.getByRole("button", { name: "Next month, Month" }));
    expect(live).toHaveTextContent("January 2027");
  });

  it("doesn't read a month picked in the dialog out a second time after an arrow step", async () => {
    function Field() {
      const [value, setValue] = useState("2026-12");
      return <MonthPicker value={value} onChange={setValue} theme="light" ariaLabel="Month" />;
    }
    const { container } = render(<Field />);
    const live = container.querySelector("[aria-live='polite']")!;
    await userEvent.click(screen.getByRole("button", { name: "Next month, Month" }));
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    await userEvent.click(screen.getByRole("button", { name: "March 2027" }));
    // Focus back on the trigger reads "March 2027" with its name.
    expect(screen.getByRole("button", { name: "Month" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Month" })).toHaveTextContent("March 2027");
    expect(live).toHaveTextContent(/^$/);
  });

  it("opens as a modal dialog", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });
});
