import type React from "react";
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import QuoteShell from "./QuoteShell";
import { Maintenance, maintenanceIntro } from "./ProposalSections";
import type { ClientQuote, MaintenancePlan, MaintenanceSection } from "@/types/quote";

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <HelmetProvider>
        <QuoteShell title="Test">{ui}</QuoteShell>
      </HelmetProvider>
    </MemoryRouter>,
  );

const plan = (over: Partial<MaintenancePlan> = {}): MaintenancePlan => ({
  id: "care",
  name: "Care",
  monthlyMinor: 40000,
  yearlyMinor: null,
  includes: "Security and dependency updates\nUptime monitoring",
  ...over,
});

const section = (over: Partial<MaintenanceSection> = {}): MaintenanceSection => ({
  freeDays: 30,
  freeText: "Any defect found is fixed at no cost.",
  plans: [
    plan(),
    plan({ id: "plus", name: "Care Plus", monthlyMinor: 90000, includes: "- Everything in Care" }),
  ],
  note: "",
  ...over,
});

const q = (maintenance: MaintenanceSection | null | undefined) =>
  ({ currency: "GHS", extras: { needs: null, maintenance } }) as ClientQuote;

/** Text a screen reader hears: skips aria-hidden parts, keeps sr-only ones. */
const heard = (el: Element): string =>
  Array.from(el.childNodes)
    .map((n) =>
      n.nodeType === 3 // a text node
        ? (n.textContent ?? "")
        : (n as Element).getAttribute("aria-hidden") === "true"
          ? ""
          : heard(n as Element),
    )
    .join("");
const spoken = (el: Element) => heard(el).replace(/\s+/g, " ").trim();
const lines = (el: Element) => Array.from(el.querySelectorAll("p")).map(spoken);

describe("Maintenance", () => {
  it("reads prices as 'per month' and 'per year', not 'slash'", () => {
    wrap(<Maintenance quote={q(section({ plans: [plan({ yearlyMinor: 440000 })] }))} />);
    const care = screen.getByRole("heading", { name: "Care" }).closest("li") as HTMLElement;
    expect(lines(care)).toContain("GHS 400.00 per month");
    expect(lines(care)).toContain("or GHS 4,400.00 per year");
  });

  it("opens with the free period and the monthly plan sentence", () => {
    wrap(<Maintenance quote={q(section())} />);
    expect(screen.getByRole("heading", { name: "Maintenance and support" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The first 30 days after launch are included free: any defect found is fixed at no cost. After that, a monthly plan keeps the platform safe and up to date.",
      ),
    ).toBeInTheDocument();
  });

  it("shows each plan as a card with its price per period and its includes as bullets", () => {
    wrap(<Maintenance quote={q(section())} />);
    const care = screen.getByRole("heading", { name: "Care" }).closest("li") as HTMLElement;
    expect(within(care).getByText("GHS 400.00")).toHaveClass("font-bold", "tabular-nums");
    expect(lines(care)).toContain("GHS 400.00 per month");
    expect(
      within(care)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual(["Security and dependency updates", "Uptime monitoring"]);
    const plus = screen.getByRole("heading", { name: "Care Plus" }).closest("li") as HTMLElement;
    expect(within(plus).getByText("GHS 900.00")).toBeInTheDocument();
    expect(within(plus).getByText("Everything in Care")).toBeInTheDocument();
  });

  it("adds 'or <yearly> / year' under a plan offered yearly", () => {
    wrap(<Maintenance quote={q(section({ plans: [plan({ yearlyMinor: 440000 })] }))} />);
    const care = screen.getByRole("heading", { name: "Care" }).closest("li") as HTMLElement;
    expect(within(care).getByText("GHS 400.00")).toBeInTheDocument();
    expect(lines(care)).toEqual(
      expect.arrayContaining(["GHS 400.00 per month", "or GHS 4,400.00 per year"]),
    );
  });

  it("shows an old yearly-only plan per year, with no monthly price", () => {
    wrap(
      <Maintenance
        quote={q(section({ plans: [plan({ monthlyMinor: null, yearlyMinor: 500000 })] }))}
      />,
    );
    const care = screen.getByRole("heading", { name: "Care" }).closest("li") as HTMLElement;
    expect(within(care).getByText("GHS 5,000.00")).toBeInTheDocument();
    expect(lines(care)).toContain("GHS 5,000.00 per year");
    expect(lines(care).join(" ")).not.toMatch(/month/);
    expect(within(care).queryByText(/^or /)).toBeNull();
  });

  it("formats a USD quote's yearly price in USD", () => {
    wrap(
      <Maintenance
        quote={
          {
            currency: "USD",
            extras: {
              needs: null,
              maintenance: section({ plans: [plan({ monthlyMinor: 2000, yearlyMinor: 22000 })] }),
            },
          } as ClientQuote
        }
      />,
    );
    const care = screen.getByRole("heading", { name: "Care" }).closest("li") as HTMLElement;
    expect(lines(care).some((l) => /^or .*220\.00 per year$/.test(l))).toBe(true);
    expect(within(care).queryByText(/GHS/)).toBeNull();
  });

  it("links to the plan page once the project has launched", () => {
    const quote = { ...q(section()), maintenancePlanPath: "/plan/q1?s=abc" } as ClientQuote;
    wrap(<Maintenance quote={quote} />);
    const link = screen.getByRole("link", { name: "Choose a plan" });
    expect(link).toHaveAttribute("href", "/plan/q1?s=abc");
    expect(link).toHaveClass("min-h-11");
    expect(screen.queryByText(/You can start a plan after launch/)).toBeNull();
  });

  it("says plans start after launch while there is no plan link", () => {
    wrap(<Maintenance quote={q(section())} />);
    expect(screen.queryByRole("link", { name: "Choose a plan" })).toBeNull();
    expect(screen.getByText(/You can start a plan after launch/)).toBeInTheDocument();
  });

  it("states the plans are optional and outside the total", () => {
    wrap(<Maintenance quote={q(section({ note: "You can stop at any time." }))} />);
    expect(
      screen.getByText(
        "Optional, and not part of the total above. You can start a plan after launch.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("You can stop at any time.")).toBeInTheDocument();
  });

  it("is hidden when unset", () => {
    const { container } = wrap(
      <>
        <Maintenance quote={q(null)} />
        <Maintenance quote={q(undefined)} />
        <Maintenance quote={{ currency: "GHS" } as ClientQuote} />
        <Maintenance quote={q(section({ freeDays: 0, plans: [] }))} />
      </>,
    );
    expect(screen.queryByText("Maintenance and support")).toBeNull();
    expect(container.querySelectorAll("li")).toHaveLength(0);
  });

  it("shows only the free period when there are no plans", () => {
    wrap(<Maintenance quote={q(section({ plans: [] }))} />);
    expect(
      screen.getByText(
        "The first 30 days after launch are included free: any defect found is fixed at no cost.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Optional, and not part of the total/)).toBeNull();
  });
});

describe("maintenanceIntro", () => {
  it("words yearly, mixed, single-day and no-free-period cases", () => {
    const yearlyOnly = plan({ monthlyMinor: null, yearlyMinor: 500000 });
    expect(maintenanceIntro(section({ plans: [yearlyOnly] }))).toContain(
      "After that, a yearly plan keeps",
    );
    expect(maintenanceIntro(section({ plans: [plan(), { ...yearlyOnly, id: "y" }] }))).toContain(
      "After that, a plan keeps",
    );
    expect(maintenanceIntro(section({ plans: [plan({ yearlyMinor: 440000 })] }))).toContain(
      "After that, a plan keeps",
    );
    expect(maintenanceIntro(section({ freeDays: 1, plans: [] }))).toBe(
      "The first day after launch is included free: any defect found is fixed at no cost.",
    );
    expect(maintenanceIntro(section({ freeDays: 0 }))).toBe(
      "A monthly plan keeps the platform safe and up to date.",
    );
    expect(maintenanceIntro(section({ freeText: "", plans: [] }))).toBe(
      "The first 30 days after launch are included free.",
    );
  });
});
