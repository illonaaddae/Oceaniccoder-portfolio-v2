import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Education } from "@/types";
import { EducationTab } from "./EducationTab";

const base = { period: "", institution: "Accra Technical University" };
const LIST: Education[] = [
  {
    ...base,
    $id: "hnd",
    degree: "HND",
    field: "Computer Science",
    startDate: "2023-01-01",
    period: "Jan 2023 - Sep 2025",
  },
  {
    ...base,
    $id: "btech",
    degree: "BTech",
    field: "Computer Science",
    startDate: "2025-11-01",
    isOngoing: true,
  },
  {
    ...base,
    $id: "iu",
    institution: "IU",
    degree: "BSc",
    field: "B.Sc. Applied AI - 180 ECTS",
    startDate: "2026-05-01",
    isOngoing: true,
  },
  { ...base, $id: "old", degree: "Certificate", startDate: "2019-01-01", isVisible: false },
];

const renderTab = (props: Partial<React.ComponentProps<typeof EducationTab>> = {}) =>
  render(
    <EducationTab theme="light" loading={false} education={LIST} onEdit={vi.fn()} {...props} />,
  );

const rows = () =>
  within(screen.getByRole("list", { name: "Programmes" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);

describe("EducationTab", () => {
  it("lists school by school, newest first, with no remark in the header", () => {
    renderTab();
    expect(rows()).toEqual([
      "BSc in Applied AI",
      "BTech in Computer Science",
      "HND in Computer Science",
      "Certificate",
    ]);
    expect(screen.getByText("4 programmes at 2 schools")).toBeInTheDocument();
  });

  it("says each programme's status, hidden first", () => {
    renderTab();
    expect(screen.getByRole("button", { name: /^BTech.*In progress/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^HND.*Completed/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Certificate.*Hidden/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "In progress" })).toHaveTextContent("2");
  });

  it("filters by status", async () => {
    renderTab();
    const pills = screen.getByRole("group", { name: "Show programmes" });
    await userEvent.click(within(pills).getByRole("button", { name: /^Hidden/ }));
    expect(rows()).toEqual(["Certificate"]);
  });

  it("opens a programme to edit, and only reads on the public dashboard", async () => {
    const onEdit = vi.fn();
    const { unmount } = renderTab({ onEdit });
    await userEvent.click(screen.getByRole("button", { name: /^HND/ }));
    expect(onEdit).toHaveBeenCalledWith(LIST[0]);
    unmount();
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: /^HND/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New programme/ })).not.toBeInTheDocument();
  });
});
