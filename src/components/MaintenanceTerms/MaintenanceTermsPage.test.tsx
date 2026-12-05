import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import MaintenanceTermsPage from "./MaintenanceTermsPage";
import Copyright from "../Footer/Copyright";

const renderPage = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/maintenance-terms"]}>
        <MaintenanceTermsPage />
      </MemoryRouter>
    </HelmetProvider>,
  );

describe("MaintenanceTermsPage", () => {
  it("has one h1 and a heading for each part of the terms", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Maintenance plan terms",
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "What a plan is",
      "When billing starts",
      "Paying by card",
      "Paying by invoice",
      "If a payment is missed",
      "Cancelling",
      "Price",
      "Questions",
    ]);
  });

  it("says card plans renew until cancelled, with the client's own consent", () => {
    renderPage();
    expect(
      screen.getByText(/charged automatically each month or year until you cancel/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/a box you tick yourself/i)).toBeInTheDocument();
  });

  it("says the period already paid isn't refunded, including the rest of a yearly plan", () => {
    renderPage();
    expect(
      screen.getByText(
        /The period you have already paid for, including the rest of a yearly plan, is not refunded\./,
      ),
    ).toBeInTheDocument();
  });

  it("gives the missed-payment steps", () => {
    renderPage();
    expect(screen.getByText(/reminders after 3 and 6 days/i)).toBeInTheDocument();
    expect(screen.getByText(/stops on day 7/i)).toBeInTheDocument();
  });

  it("links the contact email", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "hello@oceaniccoder.dev" })).toHaveAttribute(
      "href",
      "mailto:hello@oceaniccoder.dev",
    );
  });

  it("sets the document title", async () => {
    renderPage();
    await waitFor(() => expect(document.title).toBe("Maintenance plan terms · OceanicCoder"));
  });
});

describe("Footer copyright", () => {
  it("gives both legal links a 44px tap target", () => {
    render(
      <MemoryRouter>
        <Copyright />
      </MemoryRouter>,
    );
    for (const name of ["Privacy", "Maintenance terms"])
      expect(screen.getByRole("link", { name })).toHaveClass(
        "inline-flex",
        "justify-center",
        "min-w-11",
        "items-center",
        "min-h-11",
      );
  });

  it("links to the maintenance plan terms", () => {
    render(
      <MemoryRouter>
        <Copyright />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Maintenance terms" })).toHaveAttribute(
      "href",
      "/maintenance-terms",
    );
  });
});
