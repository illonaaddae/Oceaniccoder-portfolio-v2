import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FinanceData, Fund, Txn, TxnType } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-10-01", updatedAt: "2026-10-01" };

const fund = (id: string, group: Fund["group"]): Fund => ({
  ...stamp,
  id,
  kind: "fund",
  name: id,
  group,
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
});

let seq = 0;
const txn = (type: TxnType, date: string, amountMinor: number, fundId = ""): Txn => {
  seq += 1;
  return {
    ...stamp,
    id: `p${seq}`,
    kind: "txn",
    type,
    date,
    amountMinor,
    fundId,
    toFundId: "",
    category: "",
    note: "",
  };
};

const data = (txns: Txn[]): FinanceData => ({
  funds: [fund("wealth", "wealth"), fund("rent", "rent")],
  txns,
  budgets: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  bills: [],
});

async function openProgress() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Progress" }));
}

describe("ProgressView", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  beforeEach(() => list.mockReset());

  it("sits right after Overview in the views row", async () => {
    list.mockResolvedValue(data([]));
    await openProgress();
    const nav = screen.getByRole("navigation", { name: "Finance views" });
    const names = within(nav)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(names.indexOf("Progress")).toBe(names.indexOf("Overview") + 1);
  });

  it("says there is nothing to show before anything is recorded", async () => {
    list.mockResolvedValue(data([]));
    await openProgress();
    expect(await screen.findByText(/Nothing to show yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the total saved, the change and the income-weighted savings rate", async () => {
    list.mockResolvedValue(
      data([
        txn("opening", "2026-10-02", 100_000, "wealth"),
        txn("income", "2026-11-25", 400_000),
        txn("deposit", "2026-11-26", 100_000, "wealth"),
        txn("deposit", "2026-11-26", 50_000, "rent"),
        txn("income", "2026-12-01", 100_000),
      ]),
    );
    await openProgress();
    const total = (await screen.findByText("Total saved", { selector: "p" }))
      .parentElement as HTMLElement;
    expect(total).toHaveTextContent(/GH₵\s?2,500\.00/);
    const change = screen.getByText("Change since Oct 2026").parentElement as HTMLElement;
    expect(change).toHaveTextContent(/\+GH₵\s?1,500\.00/);
    // 1,000 saved to wealth over 5,000 of income across Nov and Dec.
    const rate = screen.getByText("Average savings rate").parentElement as HTMLElement;
    expect(rate).toHaveTextContent("20%");
  });

  it("explains that cash is left out of the total", async () => {
    list.mockResolvedValue(data([txn("opening", "2026-12-01", 100, "wealth")]));
    await openProgress();
    expect(await screen.findByText(/Cash isn't included/)).toBeInTheDocument();
  });

  it("lists every month in the tables, with no rate for a month without income", async () => {
    list.mockResolvedValue(
      data([
        txn("opening", "2026-10-02", 100_000, "wealth"),
        txn("income", "2026-11-25", 400_000),
        txn("deposit", "2026-11-26", 100_000, "wealth"),
      ]),
    );
    await openProgress();
    const saved = await screen.findByRole("table", { name: "Total saved by month" });
    const savedRows = within(saved).getAllByRole("row").slice(1);
    expect(savedRows.map((r) => r.firstElementChild?.textContent)).toEqual([
      "Oct 2026",
      "Nov 2026",
      "Dec 2026",
    ]);
    expect(savedRows[1]).toHaveTextContent(/GH₵\s?2,000\.00/);

    const rates = screen.getByRole("table", { name: "Savings rate by month" });
    const rateRows = within(rates).getAllByRole("row").slice(1);
    expect(rateRows[0]).toHaveTextContent("No income recorded");
    expect(rateRows[1]).toHaveTextContent("25%");
  });

  it("hides the drawn charts from screen readers, since the tables carry the data", async () => {
    list.mockResolvedValue(data([txn("opening", "2026-12-01", 100, "wealth")]));
    await openProgress();
    await screen.findByRole("table", { name: "Total saved by month" });
    const charts = document.querySelectorAll("[data-progress-chart]");
    expect(charts).toHaveLength(2);
    charts.forEach((c) => expect(c).toHaveAttribute("aria-hidden", "true"));
  });

  it("puts the rate right after the month, so a phone shows it without scrolling", async () => {
    list.mockResolvedValue(data([txn("opening", "2026-12-01", 100, "wealth")]));
    await openProgress();
    const rates = await screen.findByRole("table", { name: "Savings rate by month" });
    const heads = within(rates)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(heads).toEqual(["Month", "Rate", "Income", "To wealth"]);
  });

  it("says when every record is dated after this month, rather than that none exist", async () => {
    list.mockResolvedValue(data([txn("opening", "2027-02-01", 10_000, "wealth")]));
    await openProgress();
    expect(await screen.findByText(/Your records start in Feb 2027/)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing to show yet/)).not.toBeInTheDocument();
  });

  it("shows a fall in savings with a minus sign and a negative rate", async () => {
    list.mockResolvedValue(
      data([
        txn("opening", "2026-11-01", 100_000, "wealth"),
        txn("income", "2026-12-01", 100_000),
        txn("withdrawal", "2026-12-02", 10_000, "wealth"),
      ]),
    );
    await openProgress();
    const change = (await screen.findByText("Change since Nov 2026")).parentElement as HTMLElement;
    expect(change).toHaveTextContent(/-\s?GH₵\s?100\.00|GH₵\s?-100\.00/);
    expect(change).not.toHaveTextContent("+");
    const rates = screen.getByRole("table", { name: "Savings rate by month" });
    expect(within(rates).getAllByRole("row")[2]).toHaveTextContent("-10%");
  });

  it("notes when only one month is recorded", async () => {
    list.mockResolvedValue(data([txn("opening", "2026-12-01", 100, "wealth")]));
    await openProgress();
    expect(await screen.findByText("Only one month recorded so far")).toBeInTheDocument();
  });

  it("names each table toggle and makes it a 44px target", async () => {
    list.mockResolvedValue(data([txn("opening", "2026-12-01", 100, "wealth")]));
    await openProgress();
    const toggles = [
      await screen.findByText("Show total saved as a table"),
      screen.getByText("Show savings rate as a table"),
    ];
    for (const t of toggles) {
      expect(t.tagName).toBe("SUMMARY");
      expect(t.className).toMatch(/\bmin-h-11\b/);
    }
  });
});
