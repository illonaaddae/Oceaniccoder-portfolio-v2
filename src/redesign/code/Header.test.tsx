import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Header from "./Header";

function renderHeader(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Header
        nav={[
          { to: "/projects", label: "Projects" },
          { to: "/about", label: "About" },
        ]}
        resolved="light"
        choose={vi.fn()}
        onMenu={vi.fn()}
        menuOpen={false}
      />
    </MemoryRouter>,
  );
}

describe("Header", () => {
  it("links the name home and the call button to /book, at the site root", () => {
    renderHeader("/about");
    expect(screen.getByRole("link", { name: "Illona Addae" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /Book a call/ })).toHaveAttribute("href", "/book");
  });

  it("marks the page being read, case pages under Projects included", () => {
    renderHeader("/projects/west-africa-wander");
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "About" })).not.toHaveAttribute("aria-current");
  });
});
