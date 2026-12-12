/* global HTMLDialogElement */
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FaGithub } from "react-icons/fa6";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CodeMenu } from "./CodeMenu";

// jsdom has <dialog> but not its modal methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

function renderMenu(path: string, onClose = vi.fn()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <CodeMenu
        open
        onClose={onClose}
        items={[
          { to: "/new/code", label: "Home", hint: "Software engineer, Accra" },
          { to: "/new/code/projects", label: "Projects", hint: "Case studies and live sites" },
        ]}
        book={{ to: "/new/code/book", label: "Book a call", hint: "30 to 60 min" }}
        email="hello@oceaniccoder.dev"
        socials={[{ label: "GitHub", href: "https://github.com/illonaaddae", Icon: FaGithub }]}
        themeControl={<button type="button">Dark theme</button>}
      />
    </MemoryRouter>,
  );
  return onClose;
}

describe("CodeMenu", () => {
  it("lists each page with its line and marks the current one, case pages included", () => {
    renderMenu("/new/code/projects/wittys-bite");
    const nav = screen.getByRole("navigation", { name: "Pages" });
    expect(nav).toHaveTextContent("Case studies and live sites");
    expect(screen.getByRole("link", { name: /Projects/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Home/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("You're here")).toBeInTheDocument();
  });

  it("offers the call, the email, socials and the site's theme button", () => {
    renderMenu("/new/code");
    expect(screen.getByRole("link", { name: /Book a call/ })).toHaveAttribute(
      "href",
      "/new/code/book",
    );
    expect(screen.getByRole("link", { name: "hello@oceaniccoder.dev" })).toHaveAttribute(
      "href",
      "mailto:hello@oceaniccoder.dev",
    );
    expect(screen.getByRole("link", { name: "GitHub (opens in a new tab)" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(screen.getByRole("button", { name: "Dark theme" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Theme" })).not.toBeInTheDocument();
  });

  it("closes from the close button", () => {
    vi.useFakeTimers();
    const onClose = renderMenu("/new/code");
    onClose.mockClear(); // the route effect calls it once on mount
    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    vi.advanceTimersByTime(400);
    expect(onClose).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
