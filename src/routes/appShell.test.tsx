import { describe, it, expect } from "vitest";
import { createRoutesFromElements } from "react-router-dom";
import clientRoutes from "./publicRoutes";
import adminRoutes from "./adminRoutes";
import { SHELL_PATHS, usesAppShell } from "./appShell";

describe("app shell paths", () => {
  it("lists exactly the client and admin routes", () => {
    const routes = createRoutesFromElements(
      <>
        {clientRoutes}
        {adminRoutes({ isAdminLoggedIn: false, onAdminLogout: () => {} })}
      </>,
    );
    expect([...SHELL_PATHS].sort()).toEqual(routes.map((r) => r.path).sort());
  });

  it("sends the dashboard and client documents to the shell, everything else to the site", () => {
    for (const path of [
      "/admin",
      "/admin/dashboard",
      "/dashboard",
      "/q/abc",
      "/q/abc/pay/s1",
      "/q/abc/paid",
      "/q/abc/invoice/s1",
      "/pay/INV-1",
      "/receipt/ref",
      "/plan/q1",
    ])
      expect(usesAppShell(path), path).toBe(true);
    for (const path of ["/", "/about", "/blog/a-post", "/admin/nope", "/q/abc/nowhere", "/pay"])
      expect(usesAppShell(path), path).toBe(false);
  });
});
