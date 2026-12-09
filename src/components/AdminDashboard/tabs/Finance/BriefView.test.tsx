import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Brief, FinanceData, Institution } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const writeBrief = vi.fn();
const saveInstitution = vi.fn();
const deleteInstitution = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    writeBrief: () => writeBrief(),
    saveInstitution: (i: unknown, v: unknown) => saveInstitution(i, v),
    deleteInstitution: (id: unknown, v: unknown) => deleteInstitution(id, v),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const brief = (fields: Partial<Brief> = {}): Brief => ({
  id: "brief-2026-12-1",
  month: "2026-12",
  by: "payday",
  createdAt: "2026-12-25T08:00:00.000Z",
  model: "gemini-3.8-flash",
  split: "GH₵ 900 to rent, then transport and upkeep.",
  pots: [
    {
      pot: "shortTerm",
      options: [
        {
          institutionId: "bog-treasury",
          institutionName: "Bank of Ghana",
          regulator: "BoG",
          product: "91-day Treasury bill",
          kind: "tbill",
          ratePct: 11.2,
          rateAsOf: "2026-12-19",
          sourceUrl: "https://www.bog.gov.gh/treasury",
          providerUrl: "https://www.bog.gov.gh",
          fit: "Short and safe.",
        },
      ],
    },
    { pot: "longTerm", options: [] },
  ],
  learn: [{ title: "How T-bills work", url: "https://www.youtube.com/watch?v=abc" }],
  cedi: "The cedi eased against the dollar.",
  sources: [{ title: "Treasury bill rates", uri: "https://www.bog.gov.gh/rates" }],
  ...fields,
});

const seed: Institution = {
  id: "bog-treasury",
  name: "Bank of Ghana",
  regulator: "BoG",
  kinds: ["tbill", "bond"],
  url: "https://www.bog.gov.gh",
  listUrl: "https://www.bog.gov.gh/list",
  checkedOn: "2026-12-08",
};

const ledger = (fields: Partial<FinanceData> = {}): FinanceData => ({
  funds: [],
  txns: [],
  budgets: [],
  expected: [],
  profile: null,
  plans: [],
  version: '"v1"',
  briefs: [brief()],
  briefsLeft: 2,
  briefSetup: null,
  institutions: [seed],
  ...fields,
});

async function openBrief() {
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Brief" }));
}

describe("BriefView", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  beforeEach(() => {
    list.mockReset().mockResolvedValue(ledger());
    writeBrief.mockReset();
    saveInstitution.mockReset().mockResolvedValue({ institution: {} });
    deleteInstitution.mockReset().mockResolvedValue({ deleted: "x" });
  });

  it("labels the brief as AI-written and not advice, above the brief", async () => {
    await openBrief();
    const article = await screen.findByRole("article", { name: "Brief for December 2026" });
    expect(
      within(article).getByText(
        "Written by AI (OpenAI) on 25 Dec 2026. Not licensed financial advice. Check the rate with the provider before you invest.",
      ),
    ).toBeInTheDocument();
    expect(
      within(article).getByText("GH₵ 900 to rent, then transport and upkeep."),
    ).toBeInTheDocument();
    expect(within(article).getByText("The cedi eased against the dollar.")).toBeInTheDocument();
  });

  it("lists each pot's options with the rate, the date checked, the source and the provider", async () => {
    await openBrief();
    const pot = (await screen.findByRole("heading", { name: "Short-term pot" })).closest(
      "section",
    )!;
    expect(within(pot).getByText("91-day Treasury bill")).toBeInTheDocument();
    expect(within(pot).getByText("11.2% a year")).toBeInTheDocument();
    expect(within(pot).getByText("Checked 19 Dec 2026")).toBeInTheDocument();
    const source = within(pot).getByRole("link", { name: /^Source for 91-day Treasury bill/ });
    expect(source).toHaveAttribute("href", "https://www.bog.gov.gh/treasury");
    const provider = within(pot).getByRole("link", {
      name: /^Provider for Bank of Ghana: their website/,
    });
    for (const link of [source, provider]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    const long = screen.getByRole("heading", { name: "Long-term pot" }).closest("section")!;
    expect(
      within(long).getByText("No option could be checked for this pot this time."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^How T-bills work/ })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=abc",
    );
  });

  it("shows the pages the AI cited as links, not folded away", async () => {
    await openBrief();
    const article = await screen.findByRole("article", { name: "Brief for December 2026" });
    expect(within(article).getByRole("heading", { name: "Pages the AI cited" })).toBeVisible();
    const page = within(article).getByRole("link", { name: /^Treasury bill rates/ });
    expect(page).toHaveAttribute("href", "https://www.bog.gov.gh/rates");
    expect(page).toBeVisible();
    expect(article.querySelector("iframe")).toBeNull();
  });

  it("writes a brief, says so while it waits, and moves to the new brief", async () => {
    let finish: (v: unknown) => void = () => {};
    writeBrief.mockReturnValue(new Promise((r) => (finish = r)));
    await openBrief();
    expect(await screen.findByText("2 left this month")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Write a brief" }));
    await waitFor(() =>
      expect(
        screen.getByText("Writing your brief…", { selector: "[role=status] span" }),
      ).toBeInTheDocument(),
    );
    const next = brief({
      id: "brief-2026-12-2",
      by: "owner",
      createdAt: "2026-12-26T09:00:00.000Z",
    });
    list.mockResolvedValue(ledger({ briefs: [next, brief()], briefsLeft: 1 }));
    finish({ brief: next, left: 1 });
    // Focus moves to the new brief's heading, not the older one now under Earlier briefs.
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById("brief-2026-12-2-title")),
    );
    expect(document.activeElement).toHaveTextContent("Brief for December 2026");
    expect(screen.getByText("Brief ready", { selector: "[role=status] span" })).toBeInTheDocument();
    expect(screen.getByText("1 left this month")).toBeInTheDocument();
  });

  it("can't be pressed at the month's cap, and says why", async () => {
    list.mockResolvedValue(ledger({ briefsLeft: 0 }));
    await openBrief();
    const button = await screen.findByRole("button", { name: "Write a brief" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText("You've had this month's briefs. The next comes on payday next month."),
    ).toBeInTheDocument();
    await userEvent.click(button);
    expect(writeBrief).not.toHaveBeenCalled();
  });

  it("says the brief isn't set up instead of offering the button", async () => {
    list.mockResolvedValue(
      ledger({ briefs: [], briefSetup: "The brief is switched off (FINANCE_AI=off)." }),
    );
    await openBrief();
    expect(await screen.findByText("The brief isn't set up.")).toBeInTheDocument();
    expect(screen.getByText("The brief is switched off (FINANCE_AI=off).")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Write a brief" })).not.toBeInTheDocument();
  });

  it("titles a brief by the payday its split is for", async () => {
    list.mockResolvedValue(
      ledger({
        briefs: [
          brief({ month: "2026-12", planMonth: "2027-01", createdAt: "2026-12-26T09:00:00.000Z" }),
        ],
      }),
    );
    await openBrief();
    expect(
      await screen.findByRole("article", { name: "Brief for January 2027" }),
    ).toBeInTheDocument();
  });

  it("keeps earlier briefs under Earlier briefs", async () => {
    const older = brief({
      id: "brief-2026-11-1",
      month: "2026-11",
      createdAt: "2026-11-25T08:00:00.000Z",
    });
    list.mockResolvedValue(ledger({ briefs: [brief(), older] }));
    await openBrief();
    const earlier = await screen.findByRole("region", { name: "Earlier briefs" });
    await userEvent.click(
      within(earlier).getByText("Brief for November 2026, written 25 Nov 2026"),
    );
    expect(within(earlier).getByRole("article", { name: "Brief for November 2026" })).toBeVisible();
  });

  it("says what goes to the AI, and edits the institutions it may name", async () => {
    await openBrief();
    const settings = await screen.findByRole("region", { name: "Brief settings" });
    expect(within(settings).getByText(/sends OpenAI your plan's amounts only/)).toBeInTheDocument();
    await userEvent.click(within(settings).getByText("Institutions the brief may name (1)"));
    expect(
      within(settings).getByText("Bank of Ghana", { selector: "[data-row-name]" }),
    ).toBeInTheDocument();
    expect(within(settings).getByRole("link", { name: /Checked 8 Dec 2026/ })).toHaveAttribute(
      "href",
      "https://www.bog.gov.gh/list",
    );
    await userEvent.click(within(settings).getByRole("button", { name: "Remove Bank of Ghana" }));
    await waitFor(() => expect(deleteInstitution).toHaveBeenCalledWith("bog-treasury", '"v1"'));

    await userEvent.type(within(settings).getByLabelText(/^Name/), "My credit union");
    await userEvent.click(within(settings).getByRole("checkbox", { name: "Fixed deposits" }));
    await userEvent.type(within(settings).getByLabelText(/^Website/), "https://example.org");
    await userEvent.click(within(settings).getByRole("button", { name: "Add institution" }));
    await waitFor(() =>
      expect(saveInstitution).toHaveBeenCalledWith(
        {
          name: "My credit union",
          regulator: "BoG",
          kinds: ["fixed_deposit"],
          url: "https://example.org",
        },
        '"v1"',
      ),
    );
  });
});
