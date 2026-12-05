import React from "react";
import { describe, it, expect, beforeAll, vi } from "vitest";
import { HelmetProvider } from "react-helmet-async";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import IntroHero from "./About/IntroHero";
import AboutHeader from "./About/SectionHeader";
import ServicesHeader from "./Services/SectionHeader";
import ContactHeader from "./Contact/SectionHeader";
import ProjectsHeader from "./Projects/SectionHeader";
import SkillsHeader from "./Skills/SectionHeader";
import SkillsSection from "./SkillsSection";
import ProjectsSection from "./ProjectsSection";

// Each page needs exactly one h1. The About intro, Services and Contact only
// render on their own routes; Projects and Skills also sit on "/", under the hero's h1.
describe("page headings", () => {
  beforeAll(() => {
    // framer-motion's whileInView needs it; jsdom has none.
    globalThis.IntersectionObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });

  it.each([
    [
      "About",
      () => (
        <MemoryRouter>
          <IntroHero />
        </MemoryRouter>
      ),
      /Hello, I'm Illona/,
    ],
    ["Services", () => <ServicesHeader />, /My Services/],
    ["Contact", () => <ContactHeader />, /Let's Connect/],
  ])("%s's title is the page's h1", (_name, Header, title) => {
    render(<Header />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
  });

  it("keeps About Me as a section heading under the About page's h1", () => {
    render(<AboutHeader isVisible stats={[]} />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/About Me/);
  });

  it.each([
    ["Projects", ProjectsHeader, /Featured Projects/],
    ["Skills", SkillsHeader, /Skills/],
  ])("%s's title is the h1 on its own page and an h2 on the home page", (_name, Header, title) => {
    const { unmount } = render(<Header pageTitle />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    unmount();
    render(<Header />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(title);
  });
});

// The sections get their page role from the route, not from the URL, so
// "/skills/" or "/Skills" (which the router also matches) keep their h1.
vi.mock("./Skills/useSkillsData", () => ({
  default: () => ({
    skills: [],
    activeSkillCategory: 0,
    animatedSkills: {},
    totalTechnologies: 0,
    projects: [],
    about: null,
    handleCategoryClick: () => {},
  }),
}));
vi.mock("./Projects/useProjectsData", () => ({
  default: () => ({
    filteredProjects: [],
    visibleProjects: [],
    projectFilters: [],
    activeProjectFilter: "all",
    handleFilterClick: () => {},
    loadMoreProjects: () => {},
  }),
}));
vi.mock("./Skills/CategoryButtons", () => ({ default: () => null }));
vi.mock("./Skills/SkillGrid", () => ({ default: () => null }));
vi.mock("./Skills/SkillsSummary", () => ({ default: () => null }));
vi.mock("./Projects/CategoryFilter", () => ({ default: () => null }));
vi.mock("./Projects/ProjectGrid", () => ({ default: () => null }));
vi.mock("./Projects/CTASection", () => ({ default: () => null }));

describe("section pages", () => {
  const renderAt = (path: string, ui: React.ReactElement) =>
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </HelmetProvider>,
    );

  it.each([
    ["/skills", SkillsSection],
    ["/skills/", SkillsSection],
    ["/Projects", ProjectsSection],
    ["/projects/", ProjectsSection],
  ])("%s has exactly one h1 when the route marks it as the page", (path, Section) => {
    renderAt(path, <Section pageTitle />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it.each([
    ["Skills", SkillsSection],
    ["Projects", ProjectsSection],
  ])("%s has no h1 on the home page", (_name, Section) => {
    renderAt("/", <Section />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});
