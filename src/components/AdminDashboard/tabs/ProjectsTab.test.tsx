import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project } from "@/types";
import { ProjectsTab } from "./ProjectsTab";

const project = (over: Partial<Project>): Project => ({
  $id: "p1",
  title: "Shop",
  description: "An online shop",
  category: "Web App",
  technologies: ["React", "Node.js"],
  status: "Completed",
  year: "2025",
  ...over,
});

const PROJECTS = [
  project({ $id: "p1", title: "Wander", kind: "client", featured: true, year: "2026" }),
  project({ $id: "p2", title: "Notes", technologies: ["Vue"], year: "2024" }),
  project({ $id: "p3", title: "Gift Genie", status: "draft", year: "2025" }),
];

const renderTab = (props: Partial<React.ComponentProps<typeof ProjectsTab>> = {}) =>
  render(
    <ProjectsTab
      theme="light"
      loading={false}
      filteredProjects={PROJECTS}
      onEdit={vi.fn()}
      {...props}
    />,
  );

const rowTitles = () =>
  within(screen.getByRole("list", { name: "Projects" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent?.split(",")[0]);

describe("ProjectsTab", () => {
  it("counts projects as bare numbers and splits client from personal", () => {
    renderTab();
    expect(screen.getByText("1 client, 2 personal")).toBeInTheDocument();
    const pills = screen.getByRole("group", { name: "Show projects" });
    expect(within(pills).getByRole("button", { name: /^Client/ })).toHaveTextContent("Client1");
  });

  it("keeps the order it was given until a column is sorted", async () => {
    renderTab();
    expect(rowTitles()).toEqual(["Wander", "Notes", "Gift Genie"]);
    await userEvent.click(screen.getByRole("button", { name: /^Year/ }));
    expect(rowTitles()).toEqual(["Wander", "Gift Genie", "Notes"]);
  });

  it("filters by type and by draft", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Personal/ }));
    expect(rowTitles()).toEqual(["Notes", "Gift Genie"]);
    await userEvent.click(screen.getByRole("button", { name: /^Drafts/ }));
    expect(rowTitles()).toEqual(["Gift Genie"]);
  });

  it("searches technologies as well as titles", async () => {
    renderTab();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search projects" }), "vue");
    expect(rowTitles()).toEqual(["Notes"]);
  });

  it("opens a project for editing from its row", async () => {
    const onEdit = vi.fn();
    renderTab({ onEdit });
    await userEvent.click(screen.getByRole("button", { name: /^Wander/ }));
    expect(onEdit).toHaveBeenCalledWith(PROJECTS[0]);
  });

  it("reads only on the public dashboard: no new project and no row buttons", () => {
    renderTab({ isReadOnly: true, onShowForm: vi.fn() });
    expect(screen.queryByRole("button", { name: "New project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Wander/ })).not.toBeInTheDocument();
    expect(screen.getByText("Wander")).toBeInTheDocument();
  });

  it("names the empty filter instead of showing a blank list", async () => {
    renderTab({ filteredProjects: [PROJECTS[1]] });
    await userEvent.click(screen.getByRole("button", { name: /^Featured/ }));
    expect(screen.getByText("No featured projects")).toBeInTheDocument();
  });
});
