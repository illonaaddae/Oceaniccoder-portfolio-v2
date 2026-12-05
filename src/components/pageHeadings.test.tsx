import React from "react";
import { describe, it, expect, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import IntroHero from "./About/IntroHero";
import AboutHeader from "./About/SectionHeader";
import ServicesHeader from "./Services/SectionHeader";
import ContactHeader from "./Contact/SectionHeader";
import ProjectsHeader from "./Projects/SectionHeader";
import SkillsHeader from "./Skills/SectionHeader";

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
