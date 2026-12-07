// Client payments in Finance → Expected: entries brought in from the site's
// quotes and invoices, Confirm received once the client has paid, USD entries
// waiting for their cedi amount, and linking an entry typed by hand.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ExpectedIncome, FinanceData, Fund } from "@/types/finance";
import { ConfirmProvider } from "../../ConfirmContext";

const list = vi.fn();
const sync = vi.fn();
const receiveExpected = vi.fn();
const linkExpected = vi.fn();
const saveExpected = vi.fn();
vi.mock("@/services/api/finance", () => ({
  financeApi: {
    list: () => list(),
    syncClientPayments: () => sync(),
    receiveExpected: (input: unknown, version: unknown) => receiveExpected(input, version),
    linkExpected: (id: string, importedId: string, version: unknown) =>
      linkExpected(id, importedId, version),
    saveExpected: (e: unknown, version: unknown) => saveExpected(e, version),
  },
}));

const { default: FinanceTab } = await import("./FinanceTab");

const stamp = { scope: "me" as const, createdAt: "2026-11-01", updatedAt: "2026-11-01" };

const rent: Fund = {
  ...stamp,
  id: "rent",
  kind: "fund",
  name: "Rent fund",
  group: "rent",
  targetMinor: 1080000,
  targetDate: "2027-01-29",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
};

const SOURCE = "West Africa Wander · Q-2026-0003 Balance";

function entry(fields: Partial<ExpectedIncome> = {}): ExpectedIncome {
  return {
    ...stamp,
    id: "cp-stage-q1-balance",
    kind: "expected",
    source: SOURCE,
    amountMinor: 800000,
    expectedDate: "2026-11-29",
    note: "",
    depositFundId: "",
    status: "expected",
    receivedTxnIds: [],
    linkKey: "stage:q1:balance",
    link: { type: "stage", quoteId: "q1", stageId: "balance", quoteNumber: "Q-2026-0003" },
    currency: "GHS",
    foreignMinor: null,
    sitePaidOn: "",
    siteAmountMinor: 800000,
    ...fields,
  };
}

const typed = entry({
  id: "e1",
  source: "West Africa balance",
  amountMinor: 750000,
  expectedDate: "2027-01-10",
  depositFundId: "rent",
  linkKey: "",
  link: null,
});

function ledger(expected: ExpectedIncome[]): FinanceData {
  return {
    funds: [rent],
    txns: [],
    budgets: [],
    profile: null,
    plans: [],
    expected,
    version: '"v1"',
  };
}

async function openExpected(expected: ExpectedIncome[]) {
  list.mockResolvedValue(ledger(expected));
  render(
    <ConfirmProvider>
      <FinanceTab theme="light" />
    </ConfirmProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
}

const row = (name: string) => screen.getByRole("listitem", { name });

describe("client payments in Expected", () => {
  beforeEach(() => {
    list.mockReset();
    sync.mockReset().mockResolvedValue({ created: 0, updated: 0 });
    receiveExpected.mockReset().mockResolvedValue({});
    linkExpected.mockReset().mockResolvedValue({});
    saveExpected.mockReset().mockResolvedValue({});
  });

  it("shows where an imported entry came from", async () => {
    await openExpected([
      entry(),
      entry({
        id: "cp-invoice-i1",
        source: "Ama · INV-2026-0007",
        linkKey: "invoice:i1",
        link: { type: "invoice", invoiceId: "i1", invoiceNumber: "INV-2026-0007" },
      }),
    ]);
    expect(within(row(SOURCE)).getByText(/From Q-2026-0003/)).toBeInTheDocument();
    expect(within(row("Ama · INV-2026-0007")).getByText(/From INV-2026-0007/)).toBeInTheDocument();
  });

  it("confirms a paid cedi entry pointed at a fund in one tap", async () => {
    await openExpected([entry({ depositFundId: "rent", sitePaidOn: "2026-12-02" })]);
    const r = row(SOURCE);
    expect(within(r).getByText(/Paid on the site on 2026-12-02/)).toBeInTheDocument();
    await userEvent.click(
      within(r).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).toHaveBeenCalledWith(
      {
        id: "cp-stage-q1-balance",
        amountMinor: 800000,
        date: "2026-12-02",
        depositFundId: "rent",
        category: "Freelance",
      },
      '"v1"',
    );
    expect(await screen.findByText(`Recorded ${SOURCE} as received`)).toBeInTheDocument();
  });

  it("never confirms a USD entry in one tap, even with its cedis entered", async () => {
    await openExpected([
      entry({
        currency: "USD",
        foreignMinor: 50000,
        amountMinor: 650000,
        siteAmountMinor: null,
        depositFundId: "rent",
        sitePaidOn: "2026-12-02",
      }),
    ]);
    await userEvent.click(
      within(row(SOURCE)).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
    expect(screen.getByRole("form", { name: `Mark ${SOURCE} as received` })).toBeInTheDocument();
  });

  it("asks for the amount when hers differs from what the site says", async () => {
    await openExpected([
      entry({ amountMinor: 900000, depositFundId: "rent", sitePaidOn: "2026-12-02" }),
    ]);
    await userEvent.click(
      within(row(SOURCE)).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
    expect(screen.getByRole("form", { name: `Mark ${SOURCE} as received` })).toBeInTheDocument();
  });

  it("asks for the amount when she set it herself, even if it matches the site", async () => {
    await openExpected([
      entry({ amountSetByOwner: true, depositFundId: "rent", sitePaidOn: "2026-12-02" }),
    ]);
    await userEvent.click(
      within(row(SOURCE)).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
  });

  it("opens the form, filled in, for a paid invoice: its amount may have changed", async () => {
    const name = "Ama · INV-2026-0007";
    await openExpected([
      entry({
        id: "cp-invoice-i1",
        source: name,
        linkKey: "invoice:i1",
        link: { type: "invoice", invoiceId: "i1", invoiceNumber: "INV-2026-0007" },
        depositFundId: "rent",
        sitePaidOn: "2026-12-02",
      }),
    ]);
    await userEvent.click(
      within(row(name)).getByRole("button", { name: `Paid. Confirm received: ${name}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
    const form = screen.getByRole("form", { name: `Mark ${name} as received` });
    expect(within(form).getByLabelText(/^Amount that arrived/)).toHaveValue("8000");
  });

  it("opens the receive form, dated, for a paid entry with no fund", async () => {
    await openExpected([entry({ sitePaidOn: "2026-12-02" })]);
    await userEvent.click(
      within(row(SOURCE)).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
    const form = screen.getByRole("form", { name: `Mark ${SOURCE} as received` });
    expect(within(form).getByRole("button", { name: /^Arrived on/ })).toHaveAccessibleName(
      "Arrived on(required) Dec 2, 2026",
    );
  });

  it("asks for the cedis on a USD entry before it counts", async () => {
    await openExpected([
      entry({ currency: "USD", foreignMinor: 50000, amountMinor: 0, sitePaidOn: "2026-12-02" }),
    ]);
    const r = row(SOURCE);
    expect(within(r).getByText("Add the cedi amount to count it.")).toBeInTheDocument();
    // Paid but in dollars: the form opens for the cedis that arrived.
    await userEvent.click(
      within(r).getByRole("button", { name: `Paid. Confirm received: ${SOURCE}` }),
    );
    expect(receiveExpected).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(within(row(SOURCE)).getByRole("button", { name: `Edit ${SOURCE}` }));
    expect(screen.getByLabelText("Amount in cedis (GH₵)")).toBeInTheDocument();
  });

  it("lets an unpaid USD entry be saved with no cedi amount yet", async () => {
    await openExpected([entry({ currency: "USD", foreignMinor: 50000, amountMinor: 0 })]);
    await userEvent.click(within(row(SOURCE)).getByRole("button", { name: `Edit ${SOURCE}` }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saveExpected).toHaveBeenCalled());
    expect(saveExpected.mock.calls[0][0]).toMatchObject({ amountMinor: 0 });
  });

  it("links a hand-typed entry to the imported one", async () => {
    await openExpected([typed, entry()]);
    expect(within(row(SOURCE)).queryByRole("button", { name: /^Same as/ })).not.toBeInTheDocument();
    await userEvent.click(
      within(row("West Africa balance")).getByRole("button", {
        name: "Same as…: West Africa balance",
      }),
    );
    await userEvent.click(screen.getByRole("combobox", { name: /^Same as/ }));
    await userEvent.click(screen.getByRole("option", { name: `${SOURCE} · GH₵ 8,000.00` }));
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(linkExpected).toHaveBeenCalledWith("e1", "cp-stage-q1-balance", '"v1"');
    expect(await screen.findByText("Linked to Q-2026-0003")).toBeInTheDocument();
  });

  it("puts focus on the entry after linking it", async () => {
    // After the link the row has nothing left to link, so Same as… is gone.
    list.mockResolvedValueOnce(ledger([typed, entry()]));
    list.mockResolvedValue(ledger([{ ...typed, linkKey: "stage:q1:balance", link: entry().link }]));
    render(
      <ConfirmProvider>
        <FinanceTab theme="light" />
      </ConfirmProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Expected" }));
    await userEvent.click(screen.getByRole("button", { name: "Same as…: West Africa balance" }));
    await userEvent.click(screen.getByRole("combobox", { name: /^Same as/ }));
    await userEvent.click(screen.getByRole("option", { name: `${SOURCE} · GH₵ 8,000.00` }));
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent(/^West Africa balance$/));
  });

  it("moves focus to the choice when Link is pressed with nothing chosen", async () => {
    await openExpected([typed, entry()]);
    await userEvent.click(screen.getByRole("button", { name: "Same as…: West Africa balance" }));
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the client payment this is.");
    expect(screen.getByRole("combobox", { name: /^Same as/ })).toHaveFocus();
    expect(linkExpected).not.toHaveBeenCalled();
  });

  it("offers only entries brought in from the site, not one she typed and linked", async () => {
    await openExpected([
      typed,
      entry({ id: "e2", source: "Linked by hand", depositFundId: "rent" }),
      entry(),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Same as…: West Africa balance" }));
    await userEvent.click(screen.getByRole("combobox", { name: /^Same as/ }));
    expect(screen.queryByRole("option", { name: /^Linked by hand/ })).toBeNull();
    expect(screen.getByRole("option", { name: `${SOURCE} · GH₵ 8,000.00` })).toBeInTheDocument();
  });

  it("says a failed check out loud, and doesn't then say Updated", async () => {
    sync.mockRejectedValue(new Error("down"));
    await openExpected([typed]);
    const notice = "Couldn't check your quotes and invoices for client payments. Try Refresh.";
    await waitFor(() => expect(screen.getAllByText(notice).length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(2));
    const live = screen
      .getAllByRole("status")
      .map((el) => el.textContent)
      .join(" ");
    expect(live).toContain(notice);
    expect(live).not.toMatch(/Updated/);
  });

  it("offers no Same as… when there is nothing imported to link to", async () => {
    await openExpected([typed]);
    expect(screen.queryByRole("button", { name: /^Same as/ })).not.toBeInTheDocument();
  });
});
