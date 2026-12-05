import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PriceInput } from "./PriceInput";

describe("PriceInput", () => {
  it("marks the box invalid while a save error is shown, and describes it with the error", () => {
    render(
      <PriceInput
        id="care-yearly"
        label="Yearly price for plan 1"
        minor={0}
        onChange={vi.fn()}
        error="Enter a yearly price above zero, or untick yearly."
      />,
    );
    const box = screen.getByRole("textbox", { name: "Yearly price for plan 1" });
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Enter a yearly price above zero, or untick yearly.");
  });

  it("isn't marked invalid without an error", () => {
    render(<PriceInput id="care-monthly" label="Monthly price" minor={40000} onChange={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Monthly price" })).not.toHaveAttribute(
      "aria-invalid",
    );
  });
});
