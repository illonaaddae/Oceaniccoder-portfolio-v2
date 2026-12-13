import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route } from "react-router-dom";

// Stand-in pages: what matters here is the frame's <head> work, not the pages.
vi.mock("./routes/publicRoutes", () => ({
  default: <Route path="/q/:token" element={<h1>Your quote</h1>} />,
}));
vi.mock("./routes/adminRoutes", () => ({
  default: () => <Route path="/admin/dashboard" element={<h1>Dashboard</h1>} />,
}));

import AppShell from "./AppShell";

const fontLinks = () =>
  Array.from(document.head.querySelectorAll("link")).filter((l) =>
    /fonts\.(googleapis|gstatic)\.com/.test(l.href),
  );

function openAt(path: string) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppShell isAdminLoggedIn={false} onAdminLogout={() => {}} />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe("AppShell fonts", () => {
  afterEach(() => {
    fontLinks().forEach((l) => l.remove());
  });

  // The dashboard's CSS (src/styles/index.css, tailwind font-heading/body)
  // names Space Grotesk and Ysabeau Office; index.html no longer loads them,
  // so the site's pages never contact Google for fonts.
  it("loads the dashboard's Google Fonts once, without blocking render", async () => {
    const { unmount } = openAt("/admin/dashboard");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();

    const sheet = fontLinks().find((l) => l.rel === "stylesheet");
    expect(sheet?.href).toContain("family=Space+Grotesk");
    expect(sheet?.href).toContain("family=Ysabeau+Office");
    expect(sheet?.href).toContain("display=swap");
    expect(sheet?.href).not.toContain("JetBrains");
    expect(
      fontLinks()
        .filter((l) => l.rel === "preconnect")
        .map((l) => l.href),
    ).toEqual(["https://fonts.googleapis.com/", "https://fonts.gstatic.com/"]);

    unmount();
    openAt("/admin/dashboard");
    await screen.findByRole("heading", { name: "Dashboard" });
    expect(fontLinks().filter((l) => l.rel === "stylesheet")).toHaveLength(1);
  });

  // Client documents render in QuoteShell with the site's own fonts.
  it("loads no Google Fonts on a client document", async () => {
    openAt("/q/some-token");
    expect(await screen.findByRole("heading", { name: "Your quote" })).toBeInTheDocument();
    expect(fontLinks()).toHaveLength(0);
  });
});
