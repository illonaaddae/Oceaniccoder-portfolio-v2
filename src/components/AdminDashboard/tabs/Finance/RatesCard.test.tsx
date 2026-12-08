import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Rate } from "@/types/finance";
import { RatesCard } from "./RatesCard";

const rate = (day: string, usd: number): Rate => ({
  id: `rate-${day}`,
  day,
  usd,
  gbp: usd * 1.27,
  eur: usd * 1.09,
  source: "https://www.exchangerate-api.com",
  fetchedAt: `${day}T08:00:00.000Z`,
});

describe("RatesCard", () => {
  beforeAll(() => {
    // Recharts' ResponsiveContainer needs it; jsdom has none.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("shows the latest day's rates, what they are, and the source", () => {
    render(<RatesCard rates={[rate("2026-12-07", 11.9066)]} />);
    const card = screen.getByRole("region", { name: "Cedi rates" });
    expect(within(card).getByText("US$1 = GH₵ 11.91")).toBeInTheDocument();
    expect(within(card).getByText("£1 = GH₵ 15.12")).toBeInTheDocument();
    expect(within(card).getByText("€1 = GH₵ 12.98")).toBeInTheDocument();
    expect(within(card).getByText("Rates for 7 Dec 2026")).toBeInTheDocument();
    expect(
      within(card).getByText(
        "Mid-market rates, not the Bank of Ghana rate. For following the cedi, not trading.",
      ),
    ).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Rates By Exchange Rate API" })).toHaveAttribute(
      "href",
      "https://www.exchangerate-api.com",
    );
    expect(
      within(card).getByText("The chart starts once a few days are kept."),
    ).toBeInTheDocument();
    expect(within(card).queryByRole("table")).not.toBeInTheDocument();
  });

  it("charts recent days, one currency at a time, with a table for screen readers", async () => {
    render(
      <RatesCard
        rates={[rate("2026-12-05", 11.8), rate("2026-12-06", 11.85), rate("2026-12-07", 11.9)]}
      />,
    );
    const table = screen.getByRole("table", { name: "Cedis per US dollar, since 5 Dec 2026" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "USD" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "GBP" }));
    expect(screen.getByRole("button", { name: "GBP" })).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("table", { name: "Cedis per pound, since 5 Dec 2026" }),
    ).toHaveTextContent("15.11");
  });

  it("keeps the chart to the last 8 weeks", () => {
    const days = Array.from({ length: 70 }, (_, i) =>
      rate(new Date(Date.UTC(2026, 8, 29 + i)).toISOString().slice(0, 10), 11),
    );
    render(<RatesCard rates={days} />);
    const table = screen.getByRole("table", { name: /^Cedis per US dollar, since / });
    expect(within(table).getAllByRole("row")).toHaveLength(57);
  });

  it("counts the 8 weeks in calendar days, so days missed don't stretch the chart back", () => {
    // Weekly visits: 12 kept days spread over 11 weeks.
    const days = Array.from({ length: 12 }, (_, i) =>
      rate(new Date(Date.UTC(2026, 8, 21 + 7 * i)).toISOString().slice(0, 10), 11),
    );
    render(<RatesCard rates={days} />);
    // The last is 7 Dec; 8 weeks back reaches 13 Oct, so the first charted is 19 Oct.
    const table = screen.getByRole("table", {
      name: "Cedis per US dollar, since 19 Oct 2026",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(9);
  });

  it("says so when no rates could be loaded", () => {
    render(<RatesCard rates={[]} />);
    expect(screen.getByText("Rates couldn't be loaded today.")).toBeInTheDocument();
  });
});
