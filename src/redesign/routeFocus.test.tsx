import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { useRouteFocus } from "./shared";

/** The site's frame, reduced to what useRouteFocus needs. */
function Site() {
  useRouteFocus();
  return (
    <main id="rd-main" tabIndex={-1}>
      Home
    </main>
  );
}

/** A client page in the older frame, with its link home. */
function ClientPage() {
  return <Link to="/">Illona Addae</Link>;
}

function App({ at }: { at: string }) {
  return (
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/q/:id" element={<ClientPage />} />
        <Route path="/*" element={<Site />} />
      </Routes>
    </MemoryRouter>
  );
}

const scrollTo = vi.fn();

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window.history, "scrollRestoration");
});

describe("useRouteFocus", () => {
  it("opens the site at the top with focus on main after a link from a client page", () => {
    render(<App at="/q/abc" />);
    fireEvent.click(screen.getByRole("link", { name: "Illona Addae" }));
    expect(document.activeElement).toBe(document.getElementById("rd-main"));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "instant" });
  });

  it("leaves focus and scroll alone when the site is the first page loaded", () => {
    render(<App at="/" />);
    expect(document.activeElement).toBe(document.body);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("takes scroll restoration over while the site is open, and gives it back after", () => {
    Object.defineProperty(window.history, "scrollRestoration", {
      value: "auto",
      writable: true,
      configurable: true,
    });
    const { unmount } = render(<App at="/" />);
    expect(window.history.scrollRestoration).toBe("manual");
    unmount();
    expect(window.history.scrollRestoration).toBe("auto");
  });
});
