import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Traffic } from "@/types/traffic";

const getTraffic = vi.fn();
vi.mock("@/services/api/insights", () => ({
  getTraffic: (from: string, to: string) => getTraffic(from, to),
}));

import TrafficTab from "./TrafficTab";
import { clearTrafficCache } from "./useTraffic";

const NOW = new Date("2026-12-13T12:00:00Z");
const point = (date: string, visitors: number) => ({
  date,
  visitors,
  pageviews: visitors * 3,
  sessions: visitors,
});

const traffic = (over: Partial<Traffic> = {}): Traffic => ({
  range: { from: "2026-11-14", to: "2026-12-13", bucket: "day" },
  firstDataDay: "2026-10-01",
  partialToday: true,
  totals: {
    pageviews: 330,
    visitors: 110,
    sessions: 120,
    bounceRate: 0.45,
    avgDurationMs: 76000,
    pagesPerSession: 2.75,
  },
  compareTotals: {
    pageviews: 300,
    visitors: 100,
    sessions: 110,
    bounceRate: 0.5,
    avgDurationMs: 60000,
    pagesPerSession: 2.7,
  },
  series: [point("2026-12-11", 4), point("2026-12-12", 9), point("2026-12-13", 2)],
  compareSeries: null,
  breakdowns: {
    pages: [{ key: "/", pageviews: 120, sessions: 90 }],
    entry: [{ key: "/", sessions: 80 }],
    referrers: [{ key: "www.linkedin.com", sessions: 30 }],
    channels: [{ key: "social", sessions: 50 }],
    devices: [{ key: "mobile", sessions: 70 }],
    browsers: [{ key: "chrome", sessions: 60 }],
    os: [],
    countries: [{ key: "GH", sessions: 80 }],
  },
  events: [{ key: "form_submit:booking", count: 3 }],
  truncated: false,
  ...over,
});

beforeEach(() => {
  clearTrafficCache();
  getTraffic.mockReset();
  getTraffic.mockResolvedValue(traffic());
  window.localStorage.clear();
});

describe("TrafficTab", () => {
  it("shows the totals with their change, and every breakdown in words", async () => {
    render(<TrafficTab now={NOW} />);
    expect(screen.getByRole("heading", { level: 1, name: "Traffic" })).toBeInTheDocument();
    expect(getTraffic).toHaveBeenCalledWith("2026-11-14", "2026-12-13");
    const kpis = await screen.findByRole("region", { name: "Totals for the last 30 days" });
    expect(kpis).toHaveTextContent("Visitors110Up 10% on the 30 days before");
    expect(kpis).toHaveTextContent("Time on site1m 16s");
    expect(kpis).toHaveTextContent(
      "Left after one page45%of visitsDown 5 points on the 30 days before",
    );
    expect(screen.getByRole("region", { name: "Where they came from" })).toHaveTextContent(
      "Social media50 visits",
    );
    expect(screen.getByRole("region", { name: "Countries" })).toHaveTextContent("Ghana80 visits");
    expect(screen.getByRole("region", { name: "What they did" })).toHaveTextContent(
      "Booked a call3 times",
    );
    expect(screen.getByText(/^Counting since 1 Oct$/)).not.toHaveAttribute("role");
    expect(screen.getByRole("status")).toHaveTextContent("Showing the last 30 days.");
  });

  it("reads the chart a day at a time with the arrow keys", async () => {
    render(<TrafficTab now={NOW} />);
    const chart = await screen.findByRole("slider", { name: "Visitors per day, last 30 days" });
    // Before any key, it reads the latest day.
    expect(chart).toHaveAttribute(
      "aria-valuetext",
      expect.stringMatching(/^13 Dec \(so far\): 2 visitors.*latest day$/),
    );
    chart.focus();
    fireEvent.keyDown(chart, { key: "Home" });
    expect(chart).toHaveAttribute("aria-valuetext", "11 Dec: 4 visitors, 12 page views, first day");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(chart).toHaveAttribute("aria-valuetext", "12 Dec: 9 visitors, 27 page views");
    expect(chart).toHaveAttribute("aria-valuenow", "1");
    fireEvent.keyDown(chart, { key: "End" });
    expect(chart.getAttribute("aria-valuetext")).toMatch(/^13 Dec \(so far\): 2 visitors/);
  });

  it("starts at the latest day on the first arrow press", async () => {
    render(<TrafficTab now={NOW} />);
    const chart = await screen.findByRole("slider", { name: /Visitors per day/ });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(chart.getAttribute("aria-valuetext")).toMatch(/^13 Dec \(so far\)/);
  });

  it("asks for another range and remembers it", async () => {
    render(<TrafficTab now={NOW} />);
    await screen.findByRole("region", { name: /Totals/ });
    await userEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(getTraffic).toHaveBeenLastCalledWith("2026-12-07", "2026-12-13");
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem("oc_traffic_days")).toBe("7");
  });

  it("says when there's nothing to compare with, or no visits at all", async () => {
    getTraffic.mockResolvedValue(
      traffic({
        compareTotals: null,
        totals: {
          pageviews: 0,
          visitors: 0,
          sessions: 0,
          bounceRate: null,
          avgDurationMs: null,
          pagesPerSession: null,
        },
      }),
    );
    render(<TrafficTab now={NOW} />);
    expect(
      await screen.findByRole("heading", { name: "No visits in the last 30 days yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/on the 30 days before/)).toBeNull();
  });

  it("says why it couldn't load and tries again", async () => {
    getTraffic.mockRejectedValueOnce(new Error("Traffic data is unavailable right now."));
    render(<TrafficTab now={NOW} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Traffic data is unavailable right now.");
    await userEvent.click(within(alert).getByRole("button", { name: /Try again/ }));
    expect(await screen.findByRole("region", { name: /Totals/ })).toBeInTheDocument();
  });
});
