import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { rememberLoginReturn } from "@/services/api/session";

// Stand-ins for the two trees' pages: which tree renders is what matters here.
const site = vi.hoisted(() => ({ crash: false }));
vi.mock("./redesign/RedesignApp", async () => {
  const { useLocation } = await import("react-router-dom");
  return {
    default: function NewSite() {
      const { pathname } = useLocation();
      if (site.crash) throw new Error("render failed");
      return (
        <main>
          <h1>New site {pathname}</h1>
        </main>
      );
    },
  };
});
vi.mock("@/components/AdminLogin", () => ({ default: () => <h1>Admin sign-in</h1> }));
vi.mock("@/components/AdminDashboard", () => ({ default: () => <h1>Dashboard</h1> }));
vi.mock("@/components/Quote/QuotePage", () => ({ default: () => <h1>Your quote</h1> }));

const api = vi.hoisted(() => ({
  hasAdminSession: vi.fn(),
  incrementSiteViews: vi.fn(),
  logoutAdmin: vi.fn(),
}));
vi.mock("./services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./services/api")>()),
  ...api,
}));
const prefetch = vi.hoisted(() => ({ prefetchRoutes: vi.fn() }));
vi.mock("./utils/prefetchRoutes", () => prefetch);

import App from "./App";

function openAt(path: string) {
  window.history.pushState({}, "", path);
  return render(<App />);
}

describe("App", () => {
  beforeEach(() => {
    site.crash = false;
    sessionStorage.clear();
    api.hasAdminSession.mockResolvedValue(false);
    api.incrementSiteViews.mockResolvedValue(undefined);
    document.documentElement.className = "";
    document.documentElement.removeAttribute("data-theme");
  });
  afterEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, "", "/");
  });

  it.each(["/", "/about", "/projects/west-africa-wander", "/kind-words", "/nothing-here"])(
    "opens the new site at %s, with one main and none of the old chrome",
    async (path) => {
      openAt(path);
      expect(await screen.findByRole("heading", { name: `New site ${path}` })).toBeInTheDocument();
      expect(screen.getAllByRole("main")).toHaveLength(1);
      expect(document.getElementById("main-content")).toBeNull();
    },
  );

  it("keeps the old dashboard sign-in at /admin/dashboard", async () => {
    openAt("/admin/dashboard");
    expect(await screen.findByRole("heading", { name: "Admin sign-in" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /New site/ })).toBeNull();
  });

  // index.html's own title leaves as the app starts (src/utils/staticHead.ts),
  // so the dashboard names its tab itself.
  it.each(["/admin", "/admin/dashboard", "/dashboard"])("names the tab at %s", async (path) => {
    openAt(path);
    await waitFor(() => expect(document.title).toBe("Dashboard · Illona Addae"));
  });

  it("keeps client documents in their own frame, with one main", async () => {
    openAt("/q/some-token");
    expect(await screen.findByRole("heading", { name: "Your quote" })).toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: /New site/ })).toBeNull();
  });

  it("gives an address under a client prefix that no page answers to the new site's 404", async () => {
    openAt("/q/some-token/nowhere/at/all");
    expect(
      await screen.findByRole("heading", { name: "New site /q/some-token/nowhere/at/all" }),
    ).toBeInTheDocument();
  });

  // Static Web Apps lands the admin on "/" after GitHub sign-in.
  it("forwards a freshly signed-in admin from the home page to the dashboard", async () => {
    api.hasAdminSession.mockResolvedValue(true);
    rememberLoginReturn("/admin/dashboard");
    openAt("/");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/admin/dashboard");
  });

  it("leaves the new site's theme alone: no old .dark class on a public page", async () => {
    localStorage.setItem("oc-theme-v2", "dark");
    openAt("/");
    await screen.findByRole("heading", { name: "New site /" });
    expect(document.documentElement).not.toHaveClass("dark");
    localStorage.removeItem("oc-theme-v2");
  });

  it("shows the new site's reload panel when a page fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    site.crash = true;
    openAt("/about");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(document.querySelector(".rd")).not.toBeNull();
  });

  it("downloads no other page's code ahead of time on the public site", async () => {
    openAt("/");
    await screen.findByRole("heading", { name: "New site /" });
    expect(prefetch.prefetchRoutes).not.toHaveBeenCalled();
  });
});

// Each client document as a stand-in heading (vi.mock is hoisted, so these
// apply to the whole file; no test above opens these pages).
vi.mock("@/components/Payment/PaymentPage", () => ({ default: () => <h1>Invoice payment</h1> }));
vi.mock("@/components/Quote/CheckoutPage", () => ({ default: () => <h1>Stage checkout</h1> }));
vi.mock("@/components/Quote/PaidPage", () => ({ default: () => <h1>Payment received</h1> }));
vi.mock("@/components/Quote/StageInvoicePage", () => ({ default: () => <h1>Stage invoice</h1> }));
vi.mock("@/components/Quote/ReceiptPage", () => ({ default: () => <h1>Receipt</h1> }));
vi.mock("@/components/MaintenancePlan/MaintenancePlanPage", () => ({
  default: () => <h1>Maintenance plan</h1>,
}));

describe("App client documents and sign-in return", () => {
  beforeEach(() => {
    site.crash = false;
    sessionStorage.clear();
    api.hasAdminSession.mockResolvedValue(false);
    api.incrementSiteViews.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, "", "/");
  });

  it.each([
    ["/q/tok/paid?reference=abc", "Payment received"],
    ["/pay/INV-1", "Invoice payment"],
    ["/receipt/ref1", "Receipt"],
    ["/plan/q1", "Maintenance plan"],
    ["/q/tok/pay/s1", "Stage checkout"],
    ["/q/tok/invoice/s1", "Stage invoice"],
  ])("opens %s in the client frame, with one main and no new-site chrome", async (path, name) => {
    openAt(path);
    const heading = await screen.findByRole("heading", { name });
    // AppShell's MainLayout is the frame's one <main>.
    const main = document.getElementById("main-content");
    expect(main).not.toBeNull();
    expect(main).toContainElement(heading);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: /New site/ })).toBeNull();
    expect(screen.queryByRole("banner")).toBeNull();
    expect(document.querySelector(".rd")).toBeNull();
    expect(`${window.location.pathname}${window.location.search}`).toBe(path);
  });

  it("leaves a visitor without an admin session on the home page, storing nothing", async () => {
    openAt("/");
    await screen.findByRole("heading", { name: "New site /" });
    await waitFor(() => expect(api.hasAdminSession).toHaveBeenCalled());
    // Let the session answer settle before checking nothing moved.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.location.pathname).toBe("/");
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    expect(sessionStorage.getItem("oc:login-return")).toBeNull();
  });

  it("doesn't follow a noted sign-in return when there is no admin session", async () => {
    rememberLoginReturn("/admin/dashboard");
    openAt("/");
    await screen.findByRole("heading", { name: "New site /" });
    await waitFor(() => expect(api.hasAdminSession).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.location.pathname).toBe("/");
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
  });
});
