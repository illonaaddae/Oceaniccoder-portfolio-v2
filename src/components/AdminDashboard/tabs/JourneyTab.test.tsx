import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Journey } from "@/types";
import { JourneyTab } from "./JourneyTab";

const LIST: Journey[] = [
  { $id: "nss", role: "National Service", company: "AmaliTech", period: "Nov 2025 - Oct 2026" },
  { $id: "slint", role: "Executive Director", company: "Slint Tech", period: "2025 - Present" },
  { $id: "facio", role: "Intern", company: "Facio Tech", period: "2025 - 2026" },
  { $id: "eng", role: "Software Engineer", company: "AmaliTech", period: "Nov 2026 - Present" },
];

const renderTab = (props: Partial<React.ComponentProps<typeof JourneyTab>> = {}) =>
  render(<JourneyTab theme="light" loading={false} journey={LIST} onEdit={vi.fn()} {...props} />);

const rows = () =>
  within(screen.getByRole("list", { name: "Roles" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);

describe("JourneyTab", () => {
  it("lists like the About page: a company's roles together, newest first", () => {
    renderTab();
    expect(rows()).toEqual([
      "Software Engineer",
      "National Service",
      "Executive Director",
      "Intern",
    ]);
    expect(screen.getByText("4 roles at 3 companies")).toBeInTheDocument();
  });

  it("says whether each role is current", () => {
    renderTab();
    expect(screen.getByRole("button", { name: /^Software Engineer.*Current/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Intern.*Past/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Current" })).toHaveTextContent("2");
  });

  it("filters current and past roles", async () => {
    renderTab();
    const pills = screen.getByRole("group", { name: "Show roles" });
    await userEvent.click(within(pills).getByRole("button", { name: /^Past/ }));
    expect(rows()).toEqual(["National Service", "Intern"]);
  });

  it("opens a role to edit, and only reads on the public dashboard", async () => {
    const onEdit = vi.fn();
    const { unmount } = renderTab({ onEdit });
    await userEvent.click(screen.getByRole("button", { name: /^Intern/ }));
    expect(onEdit).toHaveBeenCalledWith(LIST[2]);
    unmount();
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: /^Intern/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New role/ })).not.toBeInTheDocument();
  });
});
