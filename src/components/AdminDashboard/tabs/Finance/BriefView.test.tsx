import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Brief, BriefOption, FinanceData, Institution } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const writeBrief = vi.fn();
const saveInstitution = vi.fn();
const deleteInstitution = vi.fn();
const saveMyBanks = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: async () => ({ created: 0, updated: 0 }),
    writeBrief: () => writeBrief(),
    saveInstitution: (i: unknown, v: unknown) => saveInstitution(i, v),
    deleteInstitution: (id: unknown, v: unknown) => deleteInstitution(id, v),
    saveMyBanks: (ids: unknown, v: unknown) => saveMyBanks(ids, v),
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
  moneyPlans: [],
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
    saveMyBanks.mockReset().mockImplementation(async (ids: string[]) => ({ myBanks: ids }));
  });

  it("shows the latest cedi rates beside the brief's note on the cedi", async () => {
    list.mockResolvedValue(
      ledger({
        rates: [
          {
            id: "r0",
            day: "2026-12-13",
            usd: 15.1,
            gbp: 19.3,
            eur: 16.5,
            source: "BoG",
            fetchedAt: "",
          },
          {
            id: "r1",
            day: "2026-12-14",
            usd: 15.2,
            gbp: 19.4,
            eur: 16.6,
            source: "BoG",
            fetchedAt: "",
          },
        ],
      }),
    );
    await openBrief();
    const cedi = await screen.findByRole("region", { name: "The cedi" });
    // Each code sits over its rate, from the newest day only.
    const pairs = within(cedi)
      .getAllByRole("term")
      .map((dt) => `${dt.textContent} ${dt.nextElementSibling?.textContent}`);
    expect(pairs).toEqual(["USD 15.20", "GBP 19.40", "EUR 16.60"]);
    expect(within(cedi).getByText("14 Dec")).toBeInTheDocument();
    expect(within(cedi).getByText("The cedi eased against the dollar.")).toBeInTheDocument();
  });

  it("marks only the pot's highest rate, and only when there is a choice", async () => {
    const tbill = brief().pots[0].options[0];
    list.mockResolvedValue(
      ledger({
        briefs: [
          brief({
            pots: [
              {
                pot: "shortTerm",
                options: [
                  tbill,
                  {
                    ...tbill,
                    product: "182-day Treasury bill",
                    ratePct: 12.4,
                    sourceUrl: "https://www.bog.gov.gh/t182",
                  },
                ],
              },
              {
                pot: "longTerm",
                options: [{ ...tbill, product: "Bond", sourceUrl: "https://x.example/bond" }],
              },
            ],
          }),
        ],
      }),
    );
    await openBrief();
    const short = await screen.findByRole("region", { name: "Short-term pot" });
    expect(within(short).getByText("2 options")).toBeInTheDocument();
    const [first, second] = within(short)
      .getAllByRole("listitem")
      .filter((li) => li.classList.contains("fin-opt"));
    expect(within(first).queryByText("Highest rate")).not.toBeInTheDocument();
    expect(within(second).getByText("Highest rate")).toBeInTheDocument();
    const long = screen.getByRole("region", { name: "Long-term pot" });
    expect(within(long).queryByText("Highest rate")).not.toBeInTheDocument();
  });

  it("labels the brief as AI-written and not advice, above the brief", async () => {
    await openBrief();
    const article = await screen.findByRole("article", { name: "Brief for December 2026" });
    expect(
      within(article).getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent ===
            "Written by AI (OpenAI)25 Dec 2026 · Not licensed financial advice. Check the rate with the provider before you invest.",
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
    // The rate is drawn large with "a year" beside it, in one paragraph.
    expect(
      within(pot).getByText((_, el) => el?.tagName === "P" && el.textContent === "11.2% a year"),
    ).toBeInTheDocument();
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

  it("moves to the very first brief once it is written", async () => {
    list.mockResolvedValue(ledger({ briefs: [] }));
    const first = brief();
    writeBrief.mockImplementation(async () => {
      list.mockResolvedValue(ledger({ briefs: [first], briefsLeft: 1 }));
      return { brief: first, left: 1 };
    });
    await openBrief();
    await userEvent.click(await screen.findByRole("button", { name: "Write a brief" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById("brief-2026-12-1-title")),
    );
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

  describe("how to buy", () => {
    const bankOf = (id: string, name: string): Institution => ({
      id,
      name,
      regulator: "BoG",
      kinds: ["fixed_deposit"],
      url: `https://${id}.example`,
      listUrl: "https://www.bog.gov.gh/list",
      checkedOn: "2026-12-08",
    });
    const absa = bankOf("bog-absa-bank-ghana-ltd", "Absa Bank Ghana LTD");
    const stanbic = bankOf("bog-stanbic-bank-ghana-limited", "Stanbic Bank Ghana Limited");
    const fidelity = bankOf("bog-fidelity", "Fidelity Bank");
    const tbill = brief().pots[0].options[0];

    async function openFor(option: BriefOption, myBanks: string[]) {
      list.mockResolvedValue(
        ledger({
          institutions: [seed, absa, stanbic, fidelity],
          myBanks,
          briefs: [
            brief({
              pots: [
                { pot: "shortTerm", options: [option] },
                { pot: "longTerm", options: [] },
              ],
            }),
          ],
        }),
      );
      await openBrief();
      const button = await screen.findByRole("button", {
        name: `How to buy this: ${option.product}`,
      });
      await userEvent.click(button);
      return {
        button,
        drawer: screen.getByRole("dialog", { name: `How to buy: ${option.product}` }),
      };
    }

    it("opens from the option, names the product and gives focus back on Escape", async () => {
      const { button, drawer } = await openFor(tbill, []);
      expect(drawer).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(button).toHaveFocus());
    });

    it("gives a fund manager's bond its provider's steps, not the auction or her banks", async () => {
      const fund: BriefOption = {
        ...tbill,
        kind: "bond",
        institutionId: "sec-sentinel-ghana-fixed-income-trust",
        institutionName: "Sentinel Ghana Fixed Income Trust",
        regulator: "SEC",
        product: "Sentinel Ghana Fixed Income Trust",
        providerUrl: "https://sentinel.example/",
      };
      const { drawer } = await openFor(fund, [absa.id]);
      expect(
        within(drawer).getByRole("heading", { name: "Through Sentinel Ghana Fixed Income Trust" }),
      ).toBeVisible();
      expect(within(drawer).queryByText(/auction/i)).toBeNull();
      expect(within(drawer).queryByText(/^Through Absa/)).toBeNull();
      expect(within(drawer).queryByText("Any other bank or broker")).toBeNull();
      expect(within(drawer).queryByText(/Add your banks/)).toBeNull();
    });

    it("shows her banks first, in her order, then any other bank closed", async () => {
      const { drawer } = await openFor(tbill, [stanbic.id, absa.id]);
      const headings = within(drawer)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent);
      expect(headings.slice(0, 2)).toEqual([
        "Through Stanbic Bank Ghana Limited",
        "Through Absa Bank Ghana LTD",
      ]);
      expect(
        within(drawer).getByText(
          "No steps for Stanbic Bank Ghana Limited yet. Use the steps below.",
        ),
      ).toBeVisible();
      expect(
        within(drawer).getByText("Fill in Absa's Treasury Bills and Bonds application form."),
      ).toBeVisible();
      const other = within(drawer).getByText("Any other bank or broker").closest("details");
      expect(other).not.toHaveAttribute("open");
    });

    it("shows the minimum from the provider's site", async () => {
      const { drawer } = await openFor(
        { ...tbill, minimumGhs: 1000, minimumSourceUrl: "https://www.bog.gov.gh/minimum" },
        [],
      );
      expect(
        within(drawer).getByText("From GH₵ 1,000.00, on the provider's own site."),
      ).toBeVisible();
      expect(within(drawer).getByRole("link", { name: /^Source/ })).toHaveAttribute(
        "href",
        "https://www.bog.gov.gh/minimum",
      );
    });

    it("shows no minimum on an older brief", async () => {
      const { drawer } = await openFor(tbill, [absa.id]);
      expect(within(drawer).queryByText(/^From GH₵/)).toBeNull();
      expect(drawer).not.toHaveTextContent("undefined");
    });

    it("points to Brief settings when no banks are set", async () => {
      const { drawer } = await openFor(tbill, []);
      expect(
        within(drawer).getByText("Add your banks in Brief settings to see their steps first."),
      ).toBeVisible();
      expect(
        within(drawer).getByRole("heading", { name: "Through any bank or broker" }),
      ).toBeVisible();
    });

    it("skips a bank no longer on the list", async () => {
      const { drawer } = await openFor(tbill, ["bog-gone", absa.id]);
      const headings = within(drawer)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent);
      expect(headings[0]).toBe("Through Absa Bank Ghana LTD");
    });

    it("points a fixed deposit at one of her banks with no written steps to that bank's site", async () => {
      const { drawer } = await openFor(
        {
          ...tbill,
          institutionId: stanbic.id,
          institutionName: stanbic.name,
          kind: "fixed_deposit",
          product: "6-month fixed deposit",
          providerUrl: stanbic.url,
        },
        [absa.id, stanbic.id],
      );
      expect(within(drawer).queryByText(/Use the steps below/)).toBeNull();
      expect(
        within(drawer).getByRole("heading", { name: "At Stanbic Bank Ghana Limited" }),
      ).toBeVisible();
      expect(within(drawer).getByRole("link", { name: /^Their website/ })).toHaveAttribute(
        "href",
        stanbic.url,
      );
    });

    it("gives a fixed deposit at another bank only that bank's steps", async () => {
      const { drawer } = await openFor(
        {
          ...tbill,
          institutionId: fidelity.id,
          institutionName: fidelity.name,
          kind: "fixed_deposit",
          product: "1-year fixed deposit",
          providerUrl: fidelity.url,
        },
        [absa.id, stanbic.id],
      );
      expect(within(drawer).queryByText(/^Through Absa/)).toBeNull();
      expect(within(drawer).getByRole("heading", { name: "At Fidelity Bank" })).toBeVisible();
      expect(within(drawer).getByRole("link", { name: /^Their website/ })).toHaveAttribute(
        "href",
        fidelity.url,
      );
    });
  });

  describe("your banks", () => {
    const bankOf = (id: string, name: string): Institution => ({
      id,
      name,
      regulator: "BoG",
      kinds: ["fixed_deposit"],
      url: `https://${id}.example`,
      listUrl: "https://www.bog.gov.gh/list",
      checkedOn: "2026-12-08",
    });
    const absa = bankOf("bog-absa-bank-ghana-ltd", "Absa Bank Ghana LTD");
    const stanbic = bankOf("bog-stanbic-bank-ghana-limited", "Stanbic Bank Ghana Limited");
    const more = ["a", "b", "c", "d"].map((x) => bankOf(`bog-${x}`, `Bank ${x.toUpperCase()}`));
    const fundManager: Institution = { ...bankOf("sec-databank", "Databank"), regulator: "SEC" };

    async function openBanks(myBanks: string[] = [], extra: Institution[] = []) {
      list.mockResolvedValue(
        ledger({ institutions: [seed, absa, stanbic, fundManager, ...extra], myBanks }),
      );
      await openBrief();
      const settings = await screen.findByRole("region", { name: "Brief settings" });
      return within(settings).getByRole("group", { name: "Your banks" });
    }
    async function add(banks: HTMLElement, name: string) {
      await userEvent.click(within(banks).getByRole("combobox", { name: /^Add a bank/ }));
      await userEvent.click(screen.getByRole("option", { name }));
      await userEvent.click(within(banks).getByRole("button", { name: "Add" }));
    }

    it("says it stays private", async () => {
      const banks = await openBanks();
      expect(banks).toHaveTextContent("Never sent to the AI.");
    });

    it("adds Absa then Stanbic and saves them in that order", async () => {
      const banks = await openBanks();
      // The reload after the save brings Absa back as hers.
      list.mockResolvedValue(
        ledger({ institutions: [seed, absa, stanbic, fundManager], myBanks: [absa.id] }),
      );
      await add(banks, "Absa Bank Ghana LTD");
      await waitFor(() => expect(saveMyBanks).toHaveBeenLastCalledWith([absa.id], '"v1"'));
      await waitFor(() => expect(within(banks).getByText("Absa Bank Ghana LTD")).toBeVisible());
      await add(banks, "Stanbic Bank Ghana Limited");
      await waitFor(() =>
        expect(saveMyBanks).toHaveBeenLastCalledWith([absa.id, stanbic.id], '"v1"'),
      );
    });

    it("moves Stanbic above Absa and keeps focus on it", async () => {
      const banks = await openBanks([absa.id, stanbic.id]);
      list.mockResolvedValue(
        ledger({
          institutions: [seed, absa, stanbic, fundManager],
          myBanks: [stanbic.id, absa.id],
        }),
      );
      await userEvent.click(
        within(banks).getByRole("button", { name: "Move Stanbic Bank Ghana Limited up" }),
      );
      await waitFor(() => expect(saveMyBanks).toHaveBeenCalledWith([stanbic.id, absa.id], '"v1"'));
      await waitFor(() =>
        expect(within(banks).getAllByRole("listitem")[0]).toHaveTextContent(
          "Stanbic Bank Ghana Limited",
        ),
      );
      expect(document.activeElement?.getAttribute("aria-label")).toMatch(
        /^Move Stanbic Bank Ghana Limited/,
      );
      expect(
        within(banks).getByRole("button", { name: "Move Stanbic Bank Ghana Limited up" }),
      ).toHaveAttribute("aria-disabled", "true");
    });

    it("removes a bank", async () => {
      const banks = await openBanks([absa.id, stanbic.id]);
      await userEvent.click(
        within(banks).getByRole("button", { name: "Remove Absa Bank Ghana LTD from your banks" }),
      );
      await waitFor(() => expect(saveMyBanks).toHaveBeenCalledWith([stanbic.id], '"v1"'));
    });

    it("offers only Bank of Ghana banks it hasn't got yet", async () => {
      const banks = await openBanks([absa.id]);
      await userEvent.click(within(banks).getByRole("combobox", { name: /^Add a bank/ }));
      const names = screen.getAllByRole("option").map((o) => o.textContent);
      expect(names).toContain("Stanbic Bank Ghana Limited");
      expect(names).not.toContain("Absa Bank Ghana LTD");
      expect(names).not.toContain("Bank of Ghana");
      expect(names).not.toContain("Databank");
    });

    it("offers a bank that also sells Treasury bills", async () => {
      const both: Institution = {
        ...bankOf("own-bank", "Own Bank"),
        kinds: ["fixed_deposit", "tbill"],
      };
      const banks = await openBanks([], [both]);
      await userEvent.click(within(banks).getByRole("combobox", { name: /^Add a bank/ }));
      expect(screen.getByRole("option", { name: "Own Bank" })).toBeVisible();
    });

    it("stops at five", async () => {
      const banks = await openBanks([absa.id, ...more.map((b) => b.id)], more);
      expect(within(banks).queryByRole("combobox", { name: /^Add a bank/ })).toBeNull();
    });
  });

  describe("the institution list", () => {
    const inst = (
      id: string,
      name: string,
      regulator: Institution["regulator"],
      fields: Partial<Institution> = {},
    ): Institution => ({
      id,
      name,
      regulator,
      kinds: ["fixed_deposit"],
      url: `https://${id}.example`,
      listUrl: `https://lists.example/${regulator}`,
      checkedOn: "2026-12-08",
      ...fields,
    });
    const many = [
      inst("absa", "Absa Bank Ghana LTD", "BoG"),
      inst("gcb", "GCB Bank Plc", "BoG"),
      { ...seed, listUrl: "https://lists.example/BoG" },
      inst("databank", "Databank Asset Management Services LTD", "SEC", { kinds: ["unit_trust"] }),
      inst("ic", "IC Securities", "GSE", { kinds: ["shares"] }),
      inst("mine", "My credit union", "BoG", {
        own: true,
        listUrl: undefined,
        checkedOn: "2026-12-15",
      }),
    ];

    async function openList() {
      list.mockResolvedValue(ledger({ institutions: many }));
      await openBrief();
      const settings = await screen.findByRole("region", { name: "Brief settings" });
      await userEvent.click(within(settings).getByText("Institutions the brief may name (6)"));
      return settings;
    }
    it("keeps focus in the list when Remove takes a group's last institution", async () => {
      const settings = await openList();
      const treasury = within(settings).getByText("Treasury bills and bonds · Bank of Ghana (1)");
      await userEvent.click(treasury);
      list.mockResolvedValue(ledger({ institutions: many.filter((i) => i.id !== seed.id) }));
      await userEvent.click(within(settings).getByRole("button", { name: "Remove Bank of Ghana" }));
      await waitFor(() =>
        expect(within(settings).getByRole("group", { name: "Institutions" })).toHaveFocus(),
      );
      expect(groupNames(settings)).not.toContain("Treasury bills and bonds · Bank of Ghana (1)");
    });

    it("opens what a refined search finds, even a group closed by hand", async () => {
      const settings = await openList();
      const search = within(settings).getByLabelText("Search institutions");
      // "g": Absa Bank Ghana and GCB; "gc": GCB alone.
      await userEvent.type(search, "g");
      const banks = within(settings).getByText("Banks · Bank of Ghana (2)");
      await userEvent.click(banks);
      expect(banks.closest("details")).not.toHaveAttribute("open");
      await userEvent.type(search, "c");
      const refined = within(settings).getByText("Banks · Bank of Ghana (1)");
      expect(refined.closest("details")).toHaveAttribute("open");
      expect(search).toHaveFocus();
    });

    it("says who licenses each institution she added", async () => {
      const settings = await openList();
      await userEvent.click(within(settings).getByText("Added by you (1)"));
      const row = within(settings)
        .getByText("My credit union", { selector: "[data-row-name]" })
        .closest("li");
      expect(row).toHaveTextContent("My credit union · Bank of Ghana · Fixed deposits");
      const absa = within(settings)
        .getByText("Absa Bank Ghana LTD", { selector: "[data-row-name]" })
        .closest("li");
      expect(absa).not.toHaveTextContent("Bank of Ghana ·");
    });

    const groupNames = (settings: HTMLElement) =>
      Array.from(settings.querySelectorAll("[data-inst-group] > summary")).map(
        (s) => s.textContent,
      );

    it("groups them by regulator, with each group's count", async () => {
      const settings = await openList();
      expect(groupNames(settings)).toEqual([
        "Banks · Bank of Ghana (2)",
        "Treasury bills and bonds · Bank of Ghana (1)",
        "Fund managers · SEC Ghana (1)",
        "Brokers · Ghana Stock Exchange (1)",
        "Added by you (1)",
      ]);
    });

    it("says once per group when it was checked, linking to the regulator's list", async () => {
      const settings = await openList();
      const banks = within(settings).getByText("Banks · Bank of Ghana (2)").closest("details")!;
      const checked = within(banks).getAllByRole("link", { name: /Checked 8 Dec 2026/ });
      expect(checked).toHaveLength(1);
      expect(checked[0]).toHaveAttribute("href", "https://lists.example/BoG");
      // Each bank is one row: its name, what it offers and Remove.
      const absa = within(banks)
        .getByText("Absa Bank Ghana LTD", { selector: "[data-row-name]" })
        .closest("li")!;
      expect(absa).toHaveTextContent("Fixed deposits");
      expect(
        within(absa).getByRole("button", { name: "Remove Absa Bank Ghana LTD" }),
      ).toBeInTheDocument();
      expect(within(absa).queryByRole("link")).toBeNull();
      const mine = within(settings).getByText("Added by you (1)").closest("details")!;
      expect(mine).toHaveTextContent("Added by you, 15 Dec 2026");
    });

    it("finds an institution by name across the groups, and says how many match", async () => {
      const settings = await openList();
      await userEvent.type(within(settings).getByLabelText("Search institutions"), "gcb");
      expect(groupNames(settings)).toEqual(["Banks · Bank of Ghana (1)"]);
      const banks = within(settings).getByText("Banks · Bank of Ghana (1)").closest("details")!;
      expect(banks).toHaveAttribute("open");
      expect(
        within(banks).getByText("GCB Bank Plc", { selector: "[data-row-name]" }),
      ).toBeInTheDocument();
      expect(within(banks).queryByText("Absa Bank Ghana LTD")).toBeNull();
      expect(within(settings).getByText("1 institution matches")).toBeInTheDocument();

      await userEvent.clear(within(settings).getByLabelText("Search institutions"));
      await userEvent.type(within(settings).getByLabelText("Search institutions"), "zzz");
      expect(groupNames(settings)).toEqual([]);
      expect(within(settings).getByText("No institution matches “zzz”.")).toBeInTheDocument();
    });
  });
});
