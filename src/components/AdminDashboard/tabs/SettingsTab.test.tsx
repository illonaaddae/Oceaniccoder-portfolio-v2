import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SettingsTab } from "./SettingsTab";

describe("SettingsTab", () => {
  it("has one page heading", () => {
    render(<SettingsTab theme="light" />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
  });

  it("says sign-in, password and two-factor are GitHub's", () => {
    render(<SettingsTab theme="dark" />);
    const panel = screen.getByRole("region", { name: "Sign-in" });
    expect(within(panel).getByText("Sign in with").closest("div")).toHaveTextContent("GitHub");
    expect(within(panel).getByText("Password and two-factor").closest("div")).toHaveTextContent(
      "Managed on GitHub",
    );
  });

  it("promises nothing that isn't built", () => {
    render(<SettingsTab theme="light" />);
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
  });
});
