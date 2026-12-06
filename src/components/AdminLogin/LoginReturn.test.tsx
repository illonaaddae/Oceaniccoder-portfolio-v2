import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import LoginReturn from "./LoginReturn";
import { rememberLoginReturn } from "@/services/api/session";

function Where() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}
const at = (path: string, isAdmin: boolean) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LoginReturn isAdmin={isAdmin} />
      <Where />
    </MemoryRouter>,
  );

describe("LoginReturn", () => {
  beforeEach(() => sessionStorage.clear());

  it("takes a freshly signed-in admin from the homepage to the dashboard", async () => {
    rememberLoginReturn("/admin/dashboard");
    at("/", true);
    expect(await screen.findByTestId("path")).toHaveTextContent("/admin/dashboard");
  });

  it("leaves a visitor or an admin who didn't just sign in where they are", () => {
    at("/", true);
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
    rememberLoginReturn("/admin/dashboard");
    at("/about", false);
    expect(screen.getAllByTestId("path")[1]).toHaveTextContent("/about");
  });
});
