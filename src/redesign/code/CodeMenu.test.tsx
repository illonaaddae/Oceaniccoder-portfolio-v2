/* global HTMLDialogElement */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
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
          { to: "/", label: "Home", hint: "Software engineer, Accra" },
          { to: "/projects", label: "Projects", hint: "Case studies and live sites" },
        ]}
        book={{ to: "/book", label: "Book a call", hint: "30 to 60 min" }}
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
    renderMenu("/projects/wittys-bite");
    const nav = screen.getByRole("navigation", { name: "Pages" });
    expect(nav).toHaveTextContent("Case studies and live sites");
    expect(screen.getByRole("link", { name: /Projects/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Home/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("You're here")).toBeInTheDocument();
  });

  it("marks Home only on the home page itself", () => {
    renderMenu("/");
    expect(screen.getByRole("link", { name: /Home/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Projects/ })).not.toHaveAttribute("aria-current");
  });

  it("does not mark Home on another page", () => {
    renderMenu("/about");
    expect(screen.getByRole("link", { name: /Home/ })).not.toHaveAttribute("aria-current");
  });

  it("offers the call, the email, socials and the site's theme button", () => {
    renderMenu("/");
    expect(screen.getByRole("link", { name: /Book a call/ })).toHaveAttribute("href", "/book");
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
    const onClose = renderMenu("/");
    onClose.mockClear(); // the route effect calls it once on mount
    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    vi.advanceTimersByTime(400);
    expect(onClose).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("after a link in it changes the page, focus goes to the new page's main, not the hamburger", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    function Site() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" className="c-head-menu" onClick={() => setOpen(true)}>
            Menu
          </button>
          <CodeMenu
            open={open}
            onClose={() => setOpen(false)}
            items={[
              { to: "/", label: "Home", hint: "Software engineer, Accra" },
              { to: "/projects", label: "Projects", hint: "Case studies and live sites" },
            ]}
            book={{ to: "/book", label: "Book a call", hint: "30 to 60 min" }}
            email="hello@oceaniccoder.dev"
            socials={[]}
            themeControl={null}
          />
          <main id="rd-main" tabIndex={-1} />
        </>
      );
    }
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Site />
      </MemoryRouter>,
    );
    const hamburger = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(hamburger);
    // As the native dialog does on close: focus goes back to what opened it.
    const plainClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
      hamburger.focus();
    };
    try {
      fireEvent.click(screen.getByRole("link", { name: /Projects/ }));
      expect(document.getElementById("rd-main")).toHaveFocus();
    } finally {
      HTMLDialogElement.prototype.close = plainClose;
      vi.restoreAllMocks();
    }
  });
});
