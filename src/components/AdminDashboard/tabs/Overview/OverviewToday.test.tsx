import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlogPost, Project } from "@/types";

const getInvoices = vi.fn();
const getPayments = vi.fn();
const getBookings = vi.fn();
const quoteAdmin = vi.fn();

vi.mock("@/services/api/invoices", () => ({ getInvoices: () => getInvoices() }));
vi.mock("@/services/api/payments", () => ({ getPayments: () => getPayments() }));
vi.mock("@/services/api/bookings", () => ({ getBookings: () => getBookings() }));
vi.mock("@/services/api/quotes", () => ({
  quoteAdmin: (action: string) => quoteAdmin(action),
}));

import { OverviewToday } from "./OverviewToday";

const NOW = new Date("2026-12-13T18:30:00Z");

function renderOverview(isReadOnly = false, siteViews: number | null = 42) {
  render(
    <MemoryRouter initialEntries={["/admin/dashboard"]}>
      <OverviewToday
        isReadOnly={isReadOnly}
        loading={false}
        waiting={{ "client-work": 2, messages: 1 }}
        projects={[{ $id: "p1", title: "Shop" } as Project]}
        blogPosts={[
          { $id: "b1", title: "Hello", published: true } as BlogPost,
          { $id: "b2", title: "Draft", published: false } as BlogPost,
        ]}
        certifications={[]}
        siteViews={siteViews}
        activity={{
          projects: [{ $id: "p1", title: "Shop", $createdAt: "2026-12-12T10:00:00Z" } as Project],
          messages: [
            {
              $id: "m1",
              name: "A visitor",
              status: "new",
              $createdAt: "2026-12-13T10:00:00Z",
            } as never,
          ],
        }}
        now={NOW}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  quoteAdmin.mockResolvedValue({
    quotes: [
      {
        id: "q1",
        quoteNumber: "Q-7",
        title: "Site",
        clientName: "Ama",
        status: "sent",
        currency: "GHS",
        totalMinor: 0,
        paidMinor: 0,
        complete: false,
        nextDue: null,
        sentAt: null,
        viewedAt: null,
        updatedAt: null,
        validUntil: "2026-12-14",
      },
    ],
  });
  getInvoices.mockResolvedValue([
    {
      $id: "i1",
      invoiceNumber: "INV-1",
      clientName: "Kofi",
      clientEmail: "k@example.com",
      items: "[]",
      currency: "GHS",
      subtotal: 500,
      tax: 0,
      total: 500,
      status: "sent",
      dueDate: "2026-12-01",
    },
  ]);
  getPayments.mockResolvedValue([
    {
      $id: "p1",
      invoiceNumber: "INV-0",
      clientName: "Esi",
      clientEmail: "e@example.com",
      amount: 250,
      currency: "USD",
      method: "card",
      status: "success",
      paidAt: "2026-12-05T10:00:00Z",
      $createdAt: "2026-12-05T10:00:00Z",
    },
  ]);
  getBookings.mockResolvedValue([
    {
      $id: "bk1",
      name: "Yaw",
      email: "y@example.com",
      phone: "",
      meetingType: "Discovery call",
      preferredDate: "2026-12-15",
      preferredTime: "10:00",
      timezone: "Africa/Accra",
      message: "",
      status: "pending",
    },
  ]);
});

describe("OverviewToday, signed in", () => {
  it("greets her by the time in Accra under one h1", () => {
    renderOverview();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good evening, Illona");
    expect(screen.getByText("Sunday 13 December")).toBeInTheDocument();
  });

  it("shows the client work steps, each a link to its tab", async () => {
    renderOverview();
    const flow = screen.getByRole("region", { name: "Client work" });
    await waitFor(() =>
      expect(within(flow).getByRole("link", { name: /Invoices/ })).toHaveTextContent(
        "Invoices1unpaid, GHS 500.00",
      ),
    );
    expect(within(flow).getByRole("link", { name: /Briefs/ })).toHaveAttribute(
      "href",
      "/admin/dashboard?tab=client-work",
    );
    expect(within(flow).getByRole("link", { name: /Quotes/ })).toHaveTextContent(
      "Quotes1waiting on the client",
    );
    expect(within(flow).getByRole("link", { name: /Payments/ })).toHaveTextContent("USD 250.00");
  });

  it("lists what needs her, overdue money first, with a word for each status", async () => {
    renderOverview();
    const needs = screen.getByRole("region", { name: "Needs you" });
    await screen.findByText("4 things need you.");
    const rows = within(needs).getAllByRole("link");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Overdue1 invoice overdue, GHS 500.00",
      "SoonQ-7 for Ama expires tomorrow",
      "New2 new briefs",
      "New1 new message",
    ]);
  });

  it("keeps each currency on its own line in Money", async () => {
    renderOverview();
    const money = screen.getByRole("region", { name: "Money" });
    await within(money).findByText("Outstanding");
    const value = (label: string) =>
      within(money).getByText(label).closest("div")?.querySelector("dd")?.textContent;
    expect(value("Outstanding")).toBe("GHS 500.00");
    expect(value("Overdue")).toBe("GHS 500.00");
    expect(value("Paid this month")).toBe("USD 250.00");
  });

  it("charts what came in each month for the main currency", async () => {
    renderOverview();
    const money = screen.getByRole("region", { name: "Money" });
    const chart = await within(money).findByRole("figure", { name: "Paid each month, USD" });
    const bars = within(chart).getAllByRole("listitem");
    expect(bars).toHaveLength(6);
    expect(bars[5]).toHaveTextContent("December 2026 (this month): USD 250.00");
    expect(bars[0]).toHaveTextContent("July 2026: USD 0.00");
  });

  it("shows the next bookings and recent activity", async () => {
    renderOverview();
    const coming = screen.getByRole("region", { name: "Coming up" });
    expect(await within(coming).findByText("Yaw")).toBeInTheDocument();
    const day = coming.querySelector("time");
    expect(day).toHaveAttribute("datetime", "2026-12-15");
    expect(day).toHaveTextContent("15 Dec");
    expect(within(coming).getByText(/^Tue · 10:00 · Discovery call$/)).toBeInTheDocument();
    expect(within(coming).getByText("To confirm")).toBeInTheDocument();
    const recent = screen.getByRole("region", { name: "Recent activity" });
    expect(within(recent).getByText("A visitor")).toBeInTheDocument();
  });

  it("shows the site and its visits on her Overview too", async () => {
    renderOverview();
    const site = screen.getByRole("region", { name: "On the site" });
    expect(within(site).getByText("Sessions").closest(".ov-step-box")).toHaveTextContent(
      "Sessions42all time, one per browser visit",
    );
    expect(within(site).getByRole("link", { name: /Posts\s*1/ })).toBeInTheDocument();
  });

  it("says the visit count couldn't load instead of showing 0", () => {
    renderOverview(false, null);
    const site = screen.getByRole("region", { name: "On the site" });
    const box = within(site).getByText("Sessions").closest(".ov-step-box") as HTMLElement;
    expect(box).toHaveTextContent("Couldn't load");
    expect(box).not.toHaveTextContent("0");
  });

  it("says which source failed, keeps the rest, and tries again", async () => {
    getInvoices.mockRejectedValueOnce(new Error("down"));
    renderOverview();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load invoices.");
    const flow = screen.getByRole("region", { name: "Client work" });
    expect(within(flow).getByRole("link", { name: /Invoices/ })).toHaveTextContent("—");
    expect(within(flow).getByRole("link", { name: /Payments/ })).toHaveTextContent("USD 250.00");

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(getInvoices).toHaveBeenCalledTimes(2);
  });
});

describe("OverviewToday, read-only", () => {
  it("shows the site only: no money, briefs or bookings, and asks for none", async () => {
    renderOverview(true);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Overview");
    const site = screen.getByRole("region", { name: "On the site" });
    expect(within(site).getByRole("link", { name: /Posts/ })).toHaveTextContent("Posts1published");
    expect(within(site).getByText("42")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Money" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
    // Messages hold visitors' details.
    expect(screen.queryByText("A visitor")).toBeNull();
    expect(quoteAdmin).not.toHaveBeenCalled();
    expect(getInvoices).not.toHaveBeenCalled();
    expect(getPayments).not.toHaveBeenCalled();
    expect(getBookings).not.toHaveBeenCalled();
  });
});
