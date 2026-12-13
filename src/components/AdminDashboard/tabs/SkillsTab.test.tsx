import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Skill } from "@/types";
import { SkillsTab } from "./SkillsTab";

const SKILLS: Skill[] = [
  { $id: "s1", name: "Node.js", percentage: 70, category: "Backend Development" },
  { $id: "s2", name: "CSS3", percentage: 82, category: "Frontend Development" },
  { $id: "s3", name: "HTML5", percentage: 95, category: "Frontend Development", icon: "SiHtml5" },
  { $id: "s4", name: "Rust", percentage: 10, category: "Currently Learning" },
];

const renderTab = (props: Partial<React.ComponentProps<typeof SkillsTab>> = {}) =>
  render(
    <SkillsTab theme="light" loading={false} filteredSkills={SKILLS} onEdit={vi.fn()} {...props} />,
  );

const rowNames = () =>
  within(screen.getByRole("list", { name: "Skills" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent?.split(",")[0]);

describe("SkillsTab", () => {
  it("lists skills as the About page does: group by group, strongest first", () => {
    renderTab();
    expect(rowNames()).toEqual(["HTML5", "CSS3", "Node.js", "Rust"]);
    expect(screen.getByText("4 skills in 3 groups")).toBeInTheDocument();
  });

  it("counts strong skills and the average level", () => {
    renderTab();
    expect(screen.getByRole("group", { name: "At 80% or more" })).toHaveTextContent("2");
    // (70 + 82 + 95 + 10) / 4 = 64.25
    expect(screen.getByRole("group", { name: "Average level" })).toHaveTextContent("64%");
  });

  it("filters by group and drops the group from each row", async () => {
    renderTab();
    const pills = screen.getByRole("group", { name: "Show skills" });
    await userEvent.click(within(pills).getByRole("button", { name: /^Frontend Development/ }));
    expect(rowNames()).toEqual(["HTML5", "CSS3"]);
    expect(screen.getByRole("button", { name: /^HTML5/ })).not.toHaveTextContent("Frontend");
  });

  it("reads each level out, and sorts by it", async () => {
    renderTab();
    expect(screen.getByRole("button", { name: /^Node\.js.*level\s*70%/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Level/ }));
    expect(rowNames()).toEqual(["HTML5", "CSS3", "Node.js", "Rust"]);
    await userEvent.click(screen.getByRole("button", { name: /^Level/ }));
    expect(rowNames()).toEqual(["Rust", "Node.js", "CSS3", "HTML5"]);
  });

  it("opens a skill to edit, and only reads on the public dashboard", async () => {
    const onEdit = vi.fn();
    const { unmount } = renderTab({ onEdit });
    await userEvent.click(screen.getByRole("button", { name: /^CSS3/ }));
    expect(onEdit).toHaveBeenCalledWith(SKILLS[1]);
    unmount();
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: /^CSS3/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /New skill/ })).toBeNull();
  });
});
