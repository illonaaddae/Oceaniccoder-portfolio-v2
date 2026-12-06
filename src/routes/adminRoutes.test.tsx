import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, useLocation } from "react-router-dom";

vi.mock("@/components/AdminLogin", () => ({ default: () => <h1>Admin sign-in</h1> }));
vi.mock("./lazyComponents", () => ({ AdminDashboard: () => <h1>Dashboard</h1> }));

import adminRoutes from "./adminRoutes";

function Where() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

describe("admin routes", () => {
  it("sends /admin to the dashboard address", async () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>{adminRoutes({ isAdminLoggedIn: false, onAdminLogout: () => {} })}</Routes>
        <Where />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Admin sign-in")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/admin/dashboard");
  });
});
