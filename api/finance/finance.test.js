// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { createHandler } = await import("./index.js");
const { createFakeFinanceRepo } = await import("../shared/finance/repo.js");

const NOW = new Date("2026-11-05T09:00:00.000Z");

/** `ticking` moves the clock on a second per request, so updatedAt differs per write. */
function setup({
  admin = true,
  docs = [],
  ticking = false,
  source = null,
  fetch,
  rateCooldown = { until: 0 },
  now: at = NOW,
  repo = createFakeFinanceRepo(docs),
  brief = { enabled: false, off: false, apiKey: "", model: "m", cap: 3 },
} = {}) {
  let requests = 0;
  const handler = createHandler({
    requireAdmin: async () =>
      admin ? { user: { email: "owner@example.com" } } : { status: 401, error: "Sign in" },
    repo: () => repo,
    now: () => (ticking ? new Date(at.getTime() + 1000 * requests++) : at),
    clientPayments: () => source,
    fetch,
    rateCooldown,
    briefConfig: () => brief,
  });
  // Like a client that has just loaded: a write without its own `version`
  // carries the current one. Tests about stale screens pass theirs.
  const call = async (body) => {
    if (body.action !== "list" && !("version" in body))
      body = { ...body, version: (await repo.read()).version };
    const context = { log: { error: vi.fn(), warn: vi.fn() } };
    await handler(context, { method: "POST", body, headers: {} });
    return { status: context.res.status, body: JSON.parse(context.res.body) };
  };
  return { repo, call };
}

async function makeFund(call, fields = {}) {
  const res = await call({ action: "saveFund", name: "Savings", group: "wealth", ...fields });
  expect(res.status).toBe(200);
  return res.body.fund;
}

describe("staticwebapp.config.json", () => {
  // SWA matches a route exactly unless it ends in a wildcard, so a plain
  // "/api/finance" left "/api/finance/" and "/api/finance/x" open to anyone.
  it("keeps every /api/finance path behind the admin role", async () => {
    const { readFile } = await import("node:fs/promises");
    const config = JSON.parse(
      await readFile(new URL("../../public/staticwebapp.config.json", import.meta.url), "utf8"),
    );
    const adminOnly = (path) =>
      config.routes.some(
        (r) =>
          r.allowedRoles?.includes("admin") &&
          (r.route.endsWith("*") ? path.startsWith(r.route.slice(0, -1)) : path === r.route),
      );
    for (const path of ["/api/finance", "/api/finance/", "/api/finance/list"])
      expect(adminOnly(path)).toBe(true);
  });
});

describe("/api/finance", () => {
  it("refuses callers who aren't the admin and reads nothing", async () => {
    const { call, repo } = setup({ admin: false });
    const spy = vi.spyOn(repo, "read");
    const res = await call({ action: "list" });
    expect(res.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects unknown actions, including inherited object keys", async () => {
    const { call } = setup();
    expect((await call({ action: "toString" })).status).toBe(400);
    expect((await call({ action: "dropAll" })).status).toBe(400);
  });

  it("creates a fund with every record in the 'me' partition", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { targetMinor: 50000, monthlyMinor: 1000 });
    expect(fund).toMatchObject({ kind: "fund", scope: "me", targetMinor: 50000, items: [] });
  });

  it("rejects amounts that aren't whole pesewas", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    for (const amountMinor of [12.5, -100, 0, "100"]) {
      const res = await call({
        action: "addTxn",
        type: "deposit",
        date: "2026-11-05",
        amountMinor,
        fundId: fund.id,
      });
      expect(res.status).toBe(400);
    }
  });

  it("rejects impossible dates", async () => {
    const { call } = setup();
    const res = await call({
      action: "addTxn",
      type: "income",
      date: "2026-02-30",
      amountMinor: 100,
    });
    expect(res.status).toBe(400);
  });

  it("refuses to take more out of a fund than it holds", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 1000,
      fundId: fund.id,
    });
    const res = await call({
      action: "addTxn",
      type: "withdrawal",
      date: "2026-11-06",
      amountMinor: 1001,
      fundId: fund.id,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("GH₵ 10.00");
    const ok = await call({
      action: "addTxn",
      type: "withdrawal",
      date: "2026-11-06",
      amountMinor: 1000,
      fundId: fund.id,
    });
    expect(ok.status).toBe(200);
  });

  it("moves money between funds with one transfer and refuses a transfer to itself", async () => {
    const { call } = setup();
    const a = await makeFund(call, { name: "A" });
    const b = await makeFund(call, { name: "B", group: "goal" });
    await call({
      action: "addTxn",
      type: "opening",
      date: "2026-11-01",
      amountMinor: 500,
      fundId: a.id,
    });
    expect(
      (
        await call({
          action: "addTxn",
          type: "transfer",
          date: "2026-11-02",
          amountMinor: 500,
          fundId: a.id,
          toFundId: a.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call({
          action: "addTxn",
          type: "transfer",
          date: "2026-11-02",
          amountMinor: 500,
          fundId: a.id,
          toFundId: b.id,
        })
      ).status,
    ).toBe(200);
  });

  it("refuses deposits into a missing or archived fund", async () => {
    const { call } = setup();
    expect(
      (
        await call({
          action: "addTxn",
          type: "deposit",
          date: "2026-11-05",
          amountMinor: 1,
          fundId: "nope",
        })
      ).status,
    ).toBe(400);
    const fund = await makeFund(call);
    await call({
      action: "saveFund",
      id: fund.id,
      name: "Savings",
      group: "wealth",
      archived: true,
    });
    const res = await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 1,
      fundId: fund.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("archived");
  });

  it("won't delete a deposit that a later withdrawal depends on", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    const dep = await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 700,
      fundId: fund.id,
    });
    await call({
      action: "addTxn",
      type: "withdrawal",
      date: "2026-11-06",
      amountMinor: 700,
      fundId: fund.id,
    });
    expect((await call({ action: "deleteTxn", id: dep.body.txn.id })).status).toBe(409);
  });

  it("won't delete a fund that has history", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 1,
      fundId: fund.id,
    });
    expect((await call({ action: "deleteFund", id: fund.id })).status).toBe(409);
  });

  it("keeps expected income out of the ledger until it is received", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Laptop", group: "goal" });
    const exp = await call({
      action: "saveExpected",
      source: "Client balance",
      amountMinor: 60000,
      expectedDate: "2026-12-15",
      depositFundId: fund.id,
    });
    expect(exp.status).toBe(200);
    expect((await call({ action: "list" })).body.txns).toHaveLength(0);

    const got = await call({
      action: "receiveExpected",
      id: exp.body.expected.id,
      amountMinor: 55000,
      date: "2026-12-16",
      depositFundId: fund.id,
    });
    expect(got.status).toBe(200);
    const { txns, expected } = (await call({ action: "list" })).body;
    expect(txns.map((t) => [t.type, t.amountMinor])).toEqual([
      ["income", 55000],
      ["deposit", 55000],
    ]);
    expect(expected[0]).toMatchObject({ status: "received", receivedOn: "2026-12-16" });

    // Receiving twice would double count it.
    expect(
      (
        await call({
          action: "receiveExpected",
          id: exp.body.expected.id,
          amountMinor: 55000,
          date: "2026-12-16",
        })
      ).status,
    ).toBe(409);
    // And its transactions can't be deleted on their own.
    expect((await call({ action: "deleteTxn", id: txns[0].id })).status).toBe(409);
  });

  it("replaces the budget for a month that already has one", async () => {
    const { call } = setup();
    const lines = [{ id: "food", label: "Food", amountMinor: 1000 }];
    await call({ action: "saveBudget", month: "2026-11", netIncomeMinor: 5000, lines });
    await call({ action: "saveBudget", month: "2026-11", netIncomeMinor: 6000, lines });
    const { budgets } = (await call({ action: "list" })).body;
    expect(budgets).toHaveLength(1);
    expect(budgets[0].netIncomeMinor).toBe(6000);
  });

  it("refuses a budget line pointing at a missing fund", async () => {
    const { call } = setup();
    const res = await call({
      action: "saveBudget",
      month: "2026-11",
      netIncomeMinor: 5000,
      lines: [{ id: "x", label: "Save", amountMinor: 100, fundId: "missing" }],
    });
    expect(res.status).toBe(400);
  });

  it("refuses two spending lines that differ only in case or spaces", async () => {
    const { call } = setup();
    const res = await call({
      action: "saveBudget",
      month: "2026-11",
      netIncomeMinor: 5000,
      lines: [
        { id: "a", label: "Food", amountMinor: 100 },
        { id: "b", label: " food ", amountMinor: 200 },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Food");
  });

  it("records overlapping receives of the same payment only once", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Laptop", group: "goal" });
    const exp = await call({ action: "saveExpected", source: "Client", amountMinor: 5000 });
    const body = {
      action: "receiveExpected",
      id: exp.body.expected.id,
      amountMinor: 5000,
      date: "2026-12-01",
      depositFundId: fund.id,
    };
    const results = await Promise.all([call(body), call(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const { txns } = (await call({ action: "list" })).body;
    expect(txns).toHaveLength(2);
  });

  async function splitSetup() {
    const { call, repo } = setup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    const pot = await makeFund(call, { name: "Pot", group: "wealth" });
    const exp = await call({ action: "saveExpected", source: "Client", amountMinor: 10000 });
    const receive = (fields) =>
      call({
        action: "receiveExpected",
        id: exp.body.expected.id,
        amountMinor: 10000,
        date: "2026-12-01",
        ...fields,
      });
    return { call, repo, rent, pot, id: exp.body.expected.id, receive };
  }

  it("receive with splits deposits into each fund in one batch", async () => {
    const { call, rent, pot, id, receive } = await splitSetup();
    const res = await receive({
      splits: [
        { fundId: rent.id, amountMinor: 6000 },
        { fundId: pot.id, amountMinor: 3000 },
      ],
    });
    expect(res.status).toBe(200);
    const { txns, expected } = (await call({ action: "list" })).body;
    expect(txns.map((t) => [t.id, t.type, t.fundId, t.amountMinor])).toEqual([
      [`rcv-${id}`, "income", "", 10000],
      [`rcvd-${id}-1`, "deposit", rent.id, 6000],
      [`rcvd-${id}-2`, "deposit", pot.id, 3000],
    ]);
    expect(expected[0].receivedTxnIds).toHaveLength(3);
  });

  it("refuses splits over the amount", async () => {
    const { call, rent, pot, receive } = await splitSetup();
    const res = await receive({
      splits: [
        { fundId: rent.id, amountMinor: 6000 },
        { fundId: pot.id, amountMinor: 4001 },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The split adds up to more than what arrived.");
    expect((await call({ action: "list" })).body.txns).toHaveLength(0);
  });

  it("refuses splits that repeat a fund, have no amount or are too many", async () => {
    const { rent, receive } = await splitSetup();
    const line = { fundId: rent.id, amountMinor: 100 };
    expect((await receive({ splits: [line, line] })).status).toBe(400);
    expect((await receive({ splits: [{ ...line, amountMinor: 0 }] })).status).toBe(400);
    expect((await receive({ splits: [{ ...line, fundId: "missing" }] })).status).toBe(400);
    expect((await receive({ splits: Array.from({ length: 6 }, () => line) })).status).toBe(400);
    expect((await receive({ splits: "rent" })).status).toBe(400);
  });

  it("refuses splits with a depositFundId", async () => {
    const { rent, receive } = await splitSetup();
    const res = await receive({
      depositFundId: rent.id,
      splits: [{ fundId: rent.id, amountMinor: 100 }],
    });
    expect(res.status).toBe(400);
  });

  it("undo removes every split deposit", async () => {
    const { call, rent, pot, id, receive } = await splitSetup();
    await receive({
      splits: [
        { fundId: rent.id, amountMinor: 6000 },
        { fundId: pot.id, amountMinor: 3000 },
      ],
    });
    expect((await call({ action: "unreceiveExpected", id })).status).toBe(200);
    expect((await call({ action: "list" })).body.txns).toHaveLength(0);
  });

  it("undoes a receive so a wrong amount can be corrected", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Laptop", group: "goal" });
    const exp = await call({
      action: "saveExpected",
      source: "Client",
      amountMinor: 5000,
      depositFundId: fund.id,
    });
    const id = exp.body.expected.id;
    await call({
      action: "receiveExpected",
      id,
      amountMinor: 4000,
      date: "2026-12-01",
      depositFundId: fund.id,
      category: "Bonus",
    });
    let data = (await call({ action: "list" })).body;
    expect(data.expected[0]).toMatchObject({ status: "received", receivedMinor: 4000 });
    expect(data.txns.find((t) => t.type === "income").category).toBe("Bonus");

    expect((await call({ action: "unreceiveExpected", id })).status).toBe(200);
    data = (await call({ action: "list" })).body;
    expect(data.txns).toHaveLength(0);
    expect(data.expected[0]).toMatchObject({ status: "expected", receivedTxnIds: [] });
    expect(
      (await call({ action: "receiveExpected", id, amountMinor: 5000, date: "2026-12-02" })).status,
    ).toBe(200);
  });

  it("won't undo a receive whose deposit was already spent", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Laptop", group: "goal" });
    const exp = await call({ action: "saveExpected", source: "Client", amountMinor: 5000 });
    await call({
      action: "receiveExpected",
      id: exp.body.expected.id,
      amountMinor: 5000,
      date: "2026-12-01",
      depositFundId: fund.id,
    });
    await call({
      action: "addTxn",
      type: "fund_spend",
      date: "2026-12-02",
      amountMinor: 5000,
      fundId: fund.id,
    });
    expect((await call({ action: "unreceiveExpected", id: exp.body.expected.id })).status).toBe(
      409,
    );
  });

  it("won't archive a fund that still holds money, or change the kind of a fund with history", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 100,
      fundId: fund.id,
    });
    const archive = await call({
      action: "saveFund",
      id: fund.id,
      name: "Savings",
      group: "wealth",
      archived: true,
    });
    expect(archive.status).toBe(409);
    const regroup = await call({ action: "saveFund", id: fund.id, name: "Savings", group: "goal" });
    expect(regroup.status).toBe(409);
    expect(
      (await call({ action: "saveFund", id: fund.id, name: "Renamed", group: "wealth" })).status,
    ).toBe(200);
  });

  it("refuses a write when the ledger changed after it was read, and writes nothing", async () => {
    const { call, repo } = setup();
    const fund = await makeFund(call);
    await call({
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 1000,
      fundId: fund.id,
    });
    const withdraw = {
      action: "addTxn",
      type: "withdrawal",
      date: "2026-11-06",
      amountMinor: 1000,
      fundId: fund.id,
    };
    // Another withdrawal lands between this request's read and its write, so
    // the balance it checked against is gone.
    const read = repo.read.bind(repo);
    vi.spyOn(repo, "read").mockImplementationOnce(async () => {
      const snapshot = await read();
      expect((await call(withdraw)).status).toBe(200);
      return snapshot;
    });
    const { version } = (await call({ action: "list" })).body;
    const res = await call({ ...withdraw, version });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("Refresh");
    const { txns } = (await call({ action: "list" })).body;
    expect(txns.filter((t) => t.type === "withdrawal")).toHaveLength(1);
  });

  it("refuses a write from a screen loaded before another write, and writes nothing", async () => {
    const { call, repo } = setup();
    const fund = await makeFund(call);
    const first = (await call({ action: "list" })).body;
    const second = (await call({ action: "list" })).body;
    expect(second.version).toBe(first.version);
    expect(typeof first.version).toBe("string");

    const deposit = {
      action: "addTxn",
      type: "deposit",
      date: "2026-11-05",
      amountMinor: 1000,
      fundId: fund.id,
    };
    expect((await call({ ...deposit, version: first.version })).status).toBe(200);
    const before = repo.docs.size;
    const stale = await call({ ...deposit, version: second.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe(
      "Something changed since this loaded. Refresh to see the latest.",
    );
    expect(repo.docs.size).toBe(before);

    const fresh = (await call({ action: "list" })).body;
    expect(fresh.version).not.toBe(first.version);
    expect((await call({ ...deposit, version: fresh.version })).status).toBe(200);
  });

  it("won't let a fund edit from a stale screen put back an older field", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { targetMinor: 50000 });
    const stale = (await call({ action: "list" })).body;
    // Another screen renames the fund.
    expect((await call({ action: "saveFund", ...fund, name: "House deposit" })).status).toBe(200);
    // The stale screen still holds the old name and sends it with a new target.
    const res = await call({
      action: "saveFund",
      ...stale.funds[0],
      targetMinor: 90000,
      version: stale.version,
    });
    expect(res.status).toBe(409);
    const [saved] = (await call({ action: "list" })).body.funds;
    expect(saved).toMatchObject({ name: "House deposit", targetMinor: 50000 });
  });

  it("refuses a write whose ledger version is not valid", async () => {
    const { call, repo } = setup();
    const res = await call({ action: "saveFund", name: "Savings", group: "wealth", version: 7 });
    expect(res.status).toBe(400);
    expect(repo.docs.size).toBe(0);
  });

  it("won't delete a transaction or undo a receive that touches an archived fund", async () => {
    const { call, repo } = setup();
    const fund = await makeFund(call, { name: "Laptop", group: "goal" });
    const exp = await call({ action: "saveExpected", source: "Client", amountMinor: 5000 });
    await call({
      action: "receiveExpected",
      id: exp.body.expected.id,
      amountMinor: 5000,
      date: "2026-12-01",
      depositFundId: fund.id,
    });
    const spend = await call({
      action: "addTxn",
      type: "fund_spend",
      date: "2026-12-02",
      amountMinor: 5000,
      fundId: fund.id,
    });
    const archive = { action: "saveFund", id: fund.id, name: "Laptop", group: "goal" };
    expect((await call({ ...archive, archived: true })).status).toBe(200);
    const before = repo.docs.size;

    const del = await call({ action: "deleteTxn", id: spend.body.txn.id });
    expect(del.status).toBe(409);
    expect(del.body.error).toBe("Laptop is archived. Restore it first.");
    const undo = await call({ action: "unreceiveExpected", id: exp.body.expected.id });
    expect(undo.status).toBe(409);
    expect(undo.body.error).toContain("Restore it first");
    expect(repo.docs.size).toBe(before);
  });

  it("won't pay for something straight from a wealth fund, but lets money out to cash or another fund", async () => {
    const { call, repo } = setup();
    const wealth = await makeFund(call, { name: "House Fund" });
    const goal = await makeFund(call, { name: "Laptop", group: "goal" });
    const move = (type, fields = {}) =>
      call({
        action: "addTxn",
        type,
        date: "2026-11-05",
        amountMinor: 100,
        fundId: wealth.id,
        ...fields,
      });
    expect((await move("deposit", { amountMinor: 1000 })).status).toBe(200);
    const before = repo.docs.size;
    const spend = await move("fund_spend");
    expect(spend.status).toBe(409);
    expect(spend.body.error).toBe(
      "House Fund is personal wealth, which isn't spent from directly. Take the money out to cash first.",
    );
    expect(repo.docs.size).toBe(before);
    expect((await move("withdrawal")).status).toBe(200);
    expect((await move("transfer", { toFundId: goal.id })).status).toBe(200);
  });

  it("only takes a starting balance for a fund with no history", async () => {
    const { call } = setup();
    const fund = await makeFund(call);
    const opening = {
      action: "addTxn",
      type: "opening",
      date: "2026-11-01",
      amountMinor: 500,
      fundId: fund.id,
    };
    expect((await call(opening)).status).toBe(200);
    const again = await call(opening);
    expect(again.status).toBe(409);
    expect(again.body.error).toContain("already has history");
    expect((await call({ action: "list" })).body.txns).toHaveLength(1);
  });

  it("only checks the funds a delete touches", async () => {
    const neg = {
      id: "neg",
      scope: "me",
      kind: "txn",
      type: "withdrawal",
      date: "2026-11-01",
      amountMinor: 50,
      fundId: "f-bad",
      toFundId: "",
      category: "",
      note: "",
    };
    const spend = {
      id: "spend",
      scope: "me",
      kind: "txn",
      type: "expense",
      date: "2026-11-02",
      amountMinor: 10,
      fundId: "",
      toFundId: "",
      category: "Food",
      note: "",
    };
    const { call } = setup({ docs: [neg, spend] });
    expect((await call({ action: "deleteTxn", id: "spend" })).status).toBe(200);
  });
  it("refuses an edit of a record that changed since its form opened, and keeps the newer value", async () => {
    const { call } = setup({ ticking: true });
    const fund = await makeFund(call, { targetMinor: 50000 });
    // Tab B opens the edit form; tab A then renames the fund.
    const opened = fund.updatedAt;
    expect((await call({ action: "saveFund", ...fund, name: "House deposit" })).status).toBe(200);
    // Tab B refreshed, so its version is current, but its form holds old values.
    const res = await call({
      action: "saveFund",
      ...fund,
      targetMinor: 90000,
      expectedUpdatedAt: opened,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("This changed since you opened it. Cancel and open it again.");
    const [saved] = (await call({ action: "list" })).body.funds;
    expect(saved).toMatchObject({ name: "House deposit", targetMinor: 50000 });
  });

  it("lets an edit save after unrelated writes when its record hasn't changed", async () => {
    const { call } = setup({ ticking: true });
    const fund = await makeFund(call);
    const other = await makeFund(call, { name: "Rent", group: "rent" });
    const lines = [{ id: "food", label: "Food", amountMinor: 1000 }];
    const plan = (
      await call({ action: "saveBudget", month: "2026-11", netIncomeMinor: 5000, lines })
    ).body.budget;
    const income = (await call({ action: "saveExpected", source: "Client", amountMinor: 7000 }))
      .body.expected;
    // Something else in the ledger changes after every form opened.
    expect((await call({ action: "saveFund", ...other, name: "Rent pot" })).status).toBe(200);

    const edits = [
      { action: "saveFund", ...fund, name: "Savings pot", expectedUpdatedAt: fund.updatedAt },
      {
        action: "saveBudget",
        month: "2026-11",
        netIncomeMinor: 6000,
        lines,
        expectedUpdatedAt: plan.updatedAt,
      },
      {
        action: "saveExpected",
        id: income.id,
        source: "Client",
        amountMinor: 8000,
        expectedUpdatedAt: income.updatedAt,
      },
    ];
    for (const edit of edits) expect((await call(edit)).status).toBe(200);
  });

  it("refuses expected-income and budget edits whose record changed or went", async () => {
    const { call } = setup({ ticking: true });
    const lines = [{ id: "food", label: "Food", amountMinor: 1000 }];
    const budget = { action: "saveBudget", month: "2026-11", netIncomeMinor: 5000, lines };
    const plan = (await call(budget)).body.budget;
    expect((await call({ ...budget, netIncomeMinor: 5500 })).status).toBe(200);
    const stalePlan = await call({
      ...budget,
      netIncomeMinor: 6000,
      expectedUpdatedAt: plan.updatedAt,
    });
    expect(stalePlan.status).toBe(409);
    const [kept] = (await call({ action: "list" })).body.budgets;
    expect(kept.netIncomeMinor).toBe(5500);
    // Deleted meanwhile: the save is refused rather than creating the plan again.
    expect((await call({ action: "deleteBudget", id: plan.id })).status).toBe(200);
    expect((await call({ ...budget, expectedUpdatedAt: kept.updatedAt })).status).toBe(409);
    expect((await call({ action: "list" })).body.budgets).toHaveLength(0);

    const item = { action: "saveExpected", source: "Client", amountMinor: 7000 };
    const income = (await call(item)).body.expected;
    expect(
      (await call({ action: "setExpectedStatus", id: income.id, status: "cancelled" })).status,
    ).toBe(200);
    const staleIncome = await call({
      ...item,
      id: income.id,
      amountMinor: 9000,
      expectedUpdatedAt: income.updatedAt,
    });
    expect(staleIncome.status).toBe(409);
    expect(staleIncome.body.error).toContain("changed since you opened it");
  });

  it("refuses a new plan for a month another screen has planned since, and keeps that plan", async () => {
    const { call } = setup({ ticking: true });
    const lines = [{ id: "food", label: "Food", amountMinor: 1000 }];
    const december = { action: "saveBudget", month: "2026-12", netIncomeMinor: 5000, lines };
    // The editor saw no December plan, so it says so and is created.
    expect((await call({ ...december, expectNew: true })).status).toBe(200);
    // A second editor that also saw none must not replace it.
    const res = await call({ ...december, netIncomeMinor: 9000, expectNew: true });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("changed since you opened it");
    const [kept] = (await call({ action: "list" })).body.budgets;
    expect(kept.netIncomeMinor).toBe(5000);
    for (const expectNew of [false, "yes", 1]) {
      expect((await call({ ...december, expectNew })).status).toBe(400);
    }
  });

  it("moves a fund's updatedAt on archive and restore, so an open edit form is refused", async () => {
    const { call } = setup({ ticking: true });
    const fund = await makeFund(call);
    const archived = (await call({ action: "saveFund", ...fund, archived: true })).body.fund;
    expect(archived.updatedAt).not.toBe(fund.updatedAt);
    const restored = (await call({ action: "saveFund", ...archived, archived: false })).body.fund;
    expect(restored.updatedAt).not.toBe(archived.updatedAt);
    const res = await call({ action: "saveFund", ...fund, expectedUpdatedAt: fund.updatedAt });
    expect(res.status).toBe(409);
  });

  it("rejects an opened-on time that isn't short text, and writes nothing", async () => {
    const { call, repo } = setup();
    const fund = await makeFund(call);
    const before = (await repo.read()).version;
    for (const expectedUpdatedAt of [7, "", "x".repeat(41), {}]) {
      const res = await call({ action: "saveFund", ...fund, name: "New", expectedUpdatedAt });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Cancel and open it again");
    }
    expect((await repo.read()).version).toBe(before);
  });

  it("never blocks a create because of writes elsewhere in the ledger", async () => {
    const { call } = setup({ ticking: true });
    await makeFund(call);
    await call({
      action: "saveFund",
      ...(await makeFund(call, { name: "Rent" })),
      name: "Rent pot",
    });
    expect((await call({ action: "saveFund", name: "Car", group: "goal" })).status).toBe(200);
    expect((await call({ action: "saveExpected", source: "Bonus", amountMinor: 100 })).status).toBe(
      200,
    );
    const lines = [{ id: "food", label: "Food", amountMinor: 1000 }];
    expect(
      (await call({ action: "saveBudget", month: "2026-12", netIncomeMinor: 5000, lines })).status,
    ).toBe(200);
  });
});

describe("payday plan records", () => {
  const profileInput = (rentFundId, fields = {}) => ({
    action: "saveProfile",
    salaries: [{ from: "2026-12", amountMinor: 600000 }],
    payday: 25,
    savingsSharePct: 20,
    emergencyMonths: 3,
    shortTermSharePct: 50,
    startTransportMinor: 40000,
    startUpkeepMinor: 150000,
    transportCategory: "Transport",
    rentFundId,
    shortTermFundId: "",
    longTermFundId: "",
    ...fields,
  });

  it("saves the profile once and replaces it on the next save", async () => {
    const { call } = setup({ ticking: true });
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    const first = await call(profileInput(rent.id));
    expect(first.status).toBe(200);
    expect(first.body.profile).toMatchObject({ id: "profile", kind: "profile", payday: 25 });
    expect((await call({ action: "list" })).body.profile.rentFundId).toBe(rent.id);

    const second = await call({
      ...profileInput(rent.id, { payday: 28 }),
      expectedUpdatedAt: first.body.profile.updatedAt,
    });
    expect(second.status).toBe(200);
    const listed = (await call({ action: "list" })).body;
    expect(listed.profile.payday).toBe(28);
    expect(listed.profile.createdAt).toBe(first.body.profile.createdAt);
  });

  it("profile stores clientEmergencySharePct 0–100", async () => {
    const { call } = setup({ ticking: true });
    const first = await call(profileInput(""));
    expect(first.body.profile.clientEmergencySharePct).toBe(50);
    const set = await call({
      ...profileInput("", { clientEmergencySharePct: 30 }),
      expectedUpdatedAt: first.body.profile.updatedAt,
    });
    expect(set.body.profile.clientEmergencySharePct).toBe(30);
    for (const bad of [-1, 101, 12.5, "40"]) {
      const res = await call({
        ...profileInput("", { clientEmergencySharePct: bad }),
        expectedUpdatedAt: set.body.profile.updatedAt,
      });
      expect(res.status).toBe(400);
    }
  });

  async function rentSetup({ targetDate = "2027-01-29", balance = 1080000, profile = true } = {}) {
    const { call, repo } = setup();
    const rent = await makeFund(call, {
      name: "Rent",
      group: "rent",
      targetMinor: 1080000,
      targetDate,
    });
    if (balance)
      await call({
        action: "addTxn",
        type: "opening",
        date: "2026-11-01",
        amountMinor: balance,
        fundId: rent.id,
      });
    if (profile) await call(profileInput(rent.id));
    const pay = (fields = {}) =>
      call({
        action: "payRent",
        amountMinor: 1080000,
        date: "2027-01-29",
        nextTargetMinor: 1200000,
        expectedUpdatedAt: rent.updatedAt,
        ...fields,
      });
    return { call, repo, rent, pay };
  }

  it("payRent spends from the rent fund and moves the renewal a year ahead", async () => {
    const { call, repo, rent, pay } = await rentSetup();
    const write = vi.spyOn(repo, "write");
    const res = await pay();
    expect(res.status).toBe(200);
    expect(write).toHaveBeenCalledTimes(1);
    expect(res.body.txn).toMatchObject({
      type: "fund_spend",
      fundId: rent.id,
      amountMinor: 1080000,
      date: "2027-01-29",
      category: "Rent",
    });
    expect(res.body.fund).toMatchObject({ targetDate: "2028-01-29", targetMinor: 1200000 });
    const { funds } = (await call({ action: "list" })).body;
    expect(funds[0]).toMatchObject({ targetDate: "2028-01-29", targetMinor: 1200000 });
  });

  it("deleting a rent payment puts the renewal and target back", async () => {
    const { call, pay } = await rentSetup();
    const { txn } = (await pay()).body;
    expect((await call({ action: "deleteTxn", id: txn.id })).status).toBe(200);
    const { funds, txns } = (await call({ action: "list" })).body;
    expect(funds[0]).toMatchObject({ targetDate: "2027-01-29", targetMinor: 1080000 });
    expect(txns.map((t) => t.type)).toEqual(["opening"]);
  });

  it("deleting a rent payment keeps a goal she has changed since", async () => {
    const { call, pay } = await rentSetup();
    const { txn, fund } = (await pay()).body;
    await call({
      action: "saveFund",
      id: fund.id,
      name: "Rent",
      group: "rent",
      targetMinor: 1300000,
      targetDate: "2028-03-01",
      expectedUpdatedAt: fund.updatedAt,
    });
    expect((await call({ action: "deleteTxn", id: txn.id })).status).toBe(200);
    const { funds } = (await call({ action: "list" })).body;
    expect(funds[0]).toMatchObject({ targetDate: "2028-03-01", targetMinor: 1300000 });
  });

  it("29 Feb rolls to 28 Feb", async () => {
    const { pay } = await rentSetup({ targetDate: "2028-02-29" });
    const res = await pay({ date: "2028-02-29" });
    expect(res.body.fund.targetDate).toBe("2029-02-28");
  });

  it("refuses more than the fund holds", async () => {
    const { call, pay } = await rentSetup({ balance: 500000 });
    const res = await pay();
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Rent only holds GH₵ 5,000.00.");
    expect((await call({ action: "list" })).body.funds[0].targetDate).toBe("2027-01-29");
  });

  it("refuses with no rent fund in Plan settings", async () => {
    const { pay } = await rentSetup({ profile: false });
    expect((await pay()).status).toBe(409);
  });

  it("refuses a rent fund changed since the form opened", async () => {
    const { pay } = await rentSetup();
    expect((await pay({ expectedUpdatedAt: "2020-01-01T00:00:00.000Z" })).status).toBe(409);
  });

  it("refuses a rent fund with no renewal date, and amounts that aren't positive", async () => {
    expect((await (await rentSetup({ targetDate: "" })).pay()).status).toBe(409);
    const { pay } = await rentSetup();
    expect((await pay({ amountMinor: 0 })).status).toBe(400);
    expect((await pay({ nextTargetMinor: 0 })).status).toBe(400);
    expect((await pay({ date: "soon" })).status).toBe(400);
  });

  it("refuses replacing a profile that changed since the form opened", async () => {
    const { call } = setup({ ticking: true });
    await call(profileInput(""));
    const res = await call({ ...profileInput(""), expectedUpdatedAt: "2020-01-01T00:00:00.000Z" });
    expect(res.status).toBe(409);
  });

  it("list has no profile and no plans before any are saved", async () => {
    const { call } = setup();
    const listed = (await call({ action: "list" })).body;
    expect(listed.profile).toBeNull();
    expect(listed.plans).toEqual([]);
  });

  it("creates the funds the plan needs in the same save, and links them", async () => {
    const { call, repo } = setup();
    const before = (await repo.read()).version;
    const res = await call(
      profileInput("", {
        newFunds: {
          rent: { name: "Rent", targetMinor: 1080000, targetDate: "2027-02-01" },
          emergency: { name: "Emergency fund" },
          shortTerm: { name: "Short-term pot" },
          longTerm: { name: "Long-term pot" },
        },
      }),
    );
    expect(res.status).toBe(200);
    const listed = (await call({ action: "list" })).body;
    const byName = Object.fromEntries(listed.funds.map((f) => [f.name, f]));
    expect(byName.Rent).toMatchObject({
      group: "rent",
      targetMinor: 1080000,
      targetDate: "2027-02-01",
    });
    expect(byName["Emergency fund"].group).toBe("emergency");
    expect(byName["Short-term pot"].group).toBe("wealth");
    expect(byName["Long-term pot"].group).toBe("wealth");
    expect(listed.profile).toMatchObject({
      rentFundId: byName.Rent.id,
      shortTermFundId: byName["Short-term pot"].id,
      longTermFundId: byName["Long-term pot"].id,
    });
  });

  it("creates only the funds asked for, keeping an existing one in its slot", async () => {
    const { call } = setup();
    const rent = await makeFund(call, { name: "My rent", group: "rent" });
    const res = await call(
      profileInput(rent.id, { newFunds: { longTerm: { name: "Long-term pot" } } }),
    );
    expect(res.status).toBe(200);
    const listed = (await call({ action: "list" })).body;
    expect(listed.funds.map((f) => f.name).sort()).toEqual(["Long-term pot", "My rent"]);
    expect(listed.profile.rentFundId).toBe(rent.id);
    expect(listed.profile.shortTermFundId).toBe("");
  });

  it("refuses new funds it can't make, and saves nothing", async () => {
    const { call, repo } = setup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    const before = (await repo.read()).version;
    for (const newFunds of [
      { car: { name: "Car" } },
      { rent: { name: "Rent 2" } }, // the slot already has a fund chosen
      { shortTerm: { name: "" } },
      { longTerm: { name: "x".repeat(61) } },
      { rent: { name: "Rent", targetMinor: -1 } },
      "rent",
      [],
    ])
      expect((await call(profileInput(rent.id, { newFunds }))).status).toBe(400);
    expect((await repo.read()).version).toBe(before);
  });

  it("refuses one fund for both investment pots, or for rent and a pot", async () => {
    const { call, repo } = setup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    const pot = await makeFund(call, { name: "Achieve", group: "wealth" });
    const before = (await repo.read()).version;
    const both = await call(
      profileInput(rent.id, { shortTermFundId: pot.id, longTermFundId: pot.id }),
    );
    expect(both.status).toBe(400);
    expect(both.body.error).toBe("Use a different fund for rent and for each pot.");
    const rentPot = await call(profileInput(rent.id, { longTermFundId: rent.id }));
    expect(rentPot.status).toBe(400);
    expect((await repo.read()).version).toBe(before);
  });

  it("refuses a new Rent fund without the year's rent", async () => {
    const { call, repo } = setup();
    const before = (await repo.read()).version;
    for (const rent of [{ name: "Rent" }, { name: "Rent", targetMinor: 0 }]) {
      const res = await call(profileInput("", { newFunds: { rent } }));
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Enter the year's rent for the new Rent fund.");
    }
    expect((await repo.read()).version).toBe(before);
  });

  it("refuses a second emergency fund, and new funds with a profile it refuses", async () => {
    const { call, repo } = setup();
    await makeFund(call, { name: "Emergency", group: "emergency" });
    const before = (await repo.read()).version;
    const twice = await call(
      profileInput("", { newFunds: { emergency: { name: "Emergency fund" } } }),
    );
    expect(twice.status).toBe(409);
    const badSalary = await call(
      profileInput("", {
        salaries: [{ from: "2026-12", amountMinor: 0 }],
        newFunds: { longTerm: { name: "Long-term pot" } },
      }),
    );
    expect(badSalary.status).toBe(400);
    for (const slot of ["__proto__", "constructor", "toString"])
      expect(
        (await call(profileInput("", { newFunds: JSON.parse(`{"${slot}": {"name": "x"}}`) })))
          .status,
      ).toBe(400);
    expect((await repo.read()).version).toBe(before);
  });

  it("refuses a profile with a fund id that isn't a fund", async () => {
    const { call } = setup();
    expect((await call(profileInput("nope"))).status).toBe(400);
    expect((await call(profileInput("", { longTermFundId: "nope" }))).status).toBe(400);
  });

  it("refuses bad salaries", async () => {
    const { call } = setup();
    for (const salaries of [
      [],
      [
        { from: "2026-12", amountMinor: 1000 },
        { from: "2026-12", amountMinor: 2000 },
      ],
      [{ from: "2026-12", amountMinor: 0 }],
      [{ from: "2026-13", amountMinor: 1000 }],
      "600000",
    ])
      expect((await call(profileInput("", { salaries }))).status).toBe(400);
  });

  it("keeps the salaries in month order", async () => {
    const { call } = setup();
    const res = await call(
      profileInput("", {
        salaries: [
          { from: "2026-12", amountMinor: 600000 },
          { from: "2026-06", amountMinor: 500000 },
        ],
      }),
    );
    expect(res.body.profile.salaries.map((s) => s.from)).toEqual(["2026-06", "2026-12"]);
  });

  it("refuses payday 0 or 32 and a share above 100", async () => {
    const { call } = setup();
    for (const fields of [
      { payday: 0 },
      { payday: 32 },
      { savingsSharePct: 101 },
      { shortTermSharePct: -1 },
      { emergencyMonths: 25 },
    ])
      expect((await call(profileInput("", fields))).status).toBe(400);
  });

  it("won't delete a fund the plan settings use", async () => {
    const { call } = setup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    await call(profileInput(rent.id));
    expect((await call({ action: "deleteFund", id: rent.id })).status).toBe(409);
  });

  it("keeps one plan per month and replaces its overrides", async () => {
    const { call } = setup({ ticking: true });
    const first = await call({
      action: "savePlanMonth",
      month: "2026-12",
      overrides: { transportMinor: 50000 },
    });
    expect(first.status).toBe(200);
    expect(first.body.plan).toMatchObject({ id: "plan-2026-12", kind: "plan", month: "2026-12" });
    await call({ action: "savePlanMonth", month: "2026-12", overrides: { upkeepMinor: 120000 } });
    const { plans } = (await call({ action: "list" })).body;
    expect(plans).toHaveLength(1);
    expect(plans[0].overrides).toEqual({ upkeepMinor: 120000 });
  });

  it("refuses an override that isn't one of the four lines", async () => {
    const { call } = setup();
    for (const overrides of [{ investMinor: 100 }, { rentMinor: -5 }, { rentMinor: 1.5 }, []])
      expect((await call({ action: "savePlanMonth", month: "2026-12", overrides })).status).toBe(
        400,
      );
  });

  it("a stale version is refused", async () => {
    const { call } = setup();
    const { version } = (await call({ action: "list" })).body;
    await makeFund(call);
    expect((await call({ ...profileInput(""), version })).status).toBe(409);
    expect(
      (await call({ action: "savePlanMonth", month: "2026-12", overrides: {}, version })).status,
    ).toBe(409);
  });
});

describe("client payments", () => {
  function quote(overrides = {}) {
    return {
      id: "q1",
      quoteNumber: "Q-2026-0003",
      clientName: "West Africa Wander",
      status: "accepted",
      currency: "GHS",
      totalMinor: 2_000_000,
      respondedAt: "2026-11-22T10:00:00Z",
      schedule: [
        { id: "deposit", label: "Deposit", percent: 60 },
        { id: "balance", label: "Balance", percent: 40 },
      ],
      payState: { due: { balance: "2026-11-29T09:00:00Z" } },
      ...overrides,
    };
  }
  const depositPaid = {
    id: "p1",
    kind: "quote",
    status: "success",
    quoteNumber: "Q-2026-0003",
    stageId: "deposit",
    paidAt: "2026-11-23T12:00:00Z",
  };
  const balancePaid = {
    ...depositPaid,
    id: "p2",
    stageId: "balance",
    paidAt: "2026-12-02T15:00:00Z",
  };

  /** A source whose rows the test can change between syncs. */
  function siteWith(rows) {
    const site = { quotes: [quote()], payments: [depositPaid], invoices: [], ...rows };
    return { site, source: { read: async () => structuredClone(site) } };
  }

  function syncSetup(rows, opts = {}) {
    const { site, source } = siteWith(rows);
    const s = setup({ source, ...opts });
    const sync = () => s.call({ action: "syncClientPayments", version: "ignored" });
    return { ...s, site, sync };
  }

  const entries = async (repo) => (await repo.read()).docs.filter((d) => d.kind === "expected");

  // Handler time is the test clock; sync dates come from the site's rows.
  it("adds each unpaid client payment to Expected, pointed at no fund", async () => {
    const { repo, sync } = syncSetup();
    const res = await sync();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ created: 1, updated: 0 });
    const [entry] = await entries(repo);
    expect(entry).toMatchObject({
      id: "cp-stage-q1-balance",
      kind: "expected",
      source: "West Africa Wander · Q-2026-0003 Balance",
      amountMinor: 800_000,
      expectedDate: "2026-11-29",
      depositFundId: "",
      status: "expected",
      receivedTxnIds: [],
      linkKey: "stage:q1:balance",
      link: { type: "stage", quoteId: "q1", stageId: "balance", quoteNumber: "Q-2026-0003" },
      currency: "GHS",
      foreignMinor: null,
      sitePaidOn: "",
    });
  });

  it("adds nothing the second time, without writing", async () => {
    const { repo, sync } = syncSetup();
    await sync();
    const before = (await repo.read()).version;
    expect((await sync()).body).toEqual({ created: 0, updated: 0 });
    expect((await repo.read()).version).toBe(before);
  });

  it("adds one entry when two syncs run at once", async () => {
    const { repo, sync } = syncSetup();
    const results = await Promise.all([sync(), sync()]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await entries(repo)).toHaveLength(1);
  });

  it("doesn't import a stage already paid, or a cancelled quote", async () => {
    const paidSite = syncSetup({ payments: [depositPaid, balancePaid] });
    await paidSite.sync();
    expect(await entries(paidSite.repo)).toEqual([]);
    const cancelled = syncSetup({ quotes: [quote({ status: "cancelled" })] });
    await cancelled.sync();
    expect(await entries(cancelled.repo)).toEqual([]);
  });

  it("marks a linked entry paid on the site, and clears it if the payment goes", async () => {
    const { repo, site, sync } = syncSetup();
    await sync();
    site.payments = [depositPaid, balancePaid];
    expect((await sync()).body).toEqual({ created: 0, updated: 1 });
    expect((await entries(repo))[0]).toMatchObject({
      sitePaidOn: "2026-12-02",
      status: "expected",
    });
    site.payments = [depositPaid];
    await sync();
    expect((await entries(repo))[0].sitePaidOn).toBe("");
  });

  it("fills the date when a later stage falls due, but keeps a date she set", async () => {
    const { repo, site, sync, call } = syncSetup({ quotes: [quote({ payState: { due: {} } })] });
    await sync();
    expect((await entries(repo))[0].expectedDate).toBe("");
    site.quotes = [quote()];
    await sync();
    const entry = (await entries(repo))[0];
    expect(entry.expectedDate).toBe("2026-11-29");
    await call({
      action: "saveExpected",
      id: entry.id,
      source: entry.source,
      amountMinor: entry.amountMinor,
      expectedDate: "2027-01-15",
      note: "",
      depositFundId: "",
    });
    site.quotes = [quote({ payState: { due: { balance: "2026-12-01T00:00:00Z" } } })];
    await sync();
    expect((await entries(repo))[0].expectedDate).toBe("2027-01-15");
  });

  it("cancels the entries of a cancelled quote, but not one already received", async () => {
    const { repo, site, sync, call } = syncSetup({
      quotes: [
        quote(),
        quote({
          id: "q2",
          quoteNumber: "Q-2026-0004",
          schedule: [{ id: "full", label: "Full", percent: 100 }],
        }),
      ],
    });
    await sync();
    await call({
      action: "receiveExpected",
      id: "cp-stage-q2-full",
      amountMinor: 2_000_000,
      date: "2026-12-05",
      depositFundId: "",
    });
    site.quotes = site.quotes.map((q) => ({ ...q, status: "cancelled" }));
    await sync();
    const byId = Object.fromEntries((await entries(repo)).map((e) => [e.id, e.status]));
    expect(byId).toEqual({ "cp-stage-q1-balance": "cancelled", "cp-stage-q2-full": "received" });
  });

  it("imports a USD stage with no cedi amount", async () => {
    const { repo, sync } = syncSetup({ quotes: [quote({ currency: "USD", totalMinor: 125_000 })] });
    await sync();
    expect((await entries(repo))[0]).toMatchObject({
      currency: "USD",
      foreignMinor: 50_000,
      amountMinor: 0,
    });
  });

  it("allows 0 cedis only on a USD entry", async () => {
    const { repo, sync, call } = syncSetup({ quotes: [quote({ currency: "USD" })] });
    await sync();
    const usd = (await entries(repo))[0];
    const save = (fields) =>
      call({
        action: "saveExpected",
        source: "X",
        expectedDate: "",
        note: "",
        depositFundId: "",
        ...fields,
      });
    expect((await save({ id: usd.id, source: usd.source, amountMinor: 0 })).status).toBe(200);
    expect((await save({ id: usd.id, source: usd.source, amountMinor: 650_000 })).status).toBe(200);
    expect((await save({ amountMinor: 0 })).status).toBe(400);
  });

  it("keeps the link when she edits an imported entry, and ignores link fields sent in", async () => {
    const { repo, sync, call } = syncSetup();
    await sync();
    const fund = await makeFund(call, { name: "Rent", group: "rent" });
    const entry = (await entries(repo))[0];
    const res = await call({
      action: "saveExpected",
      id: entry.id,
      source: entry.source,
      amountMinor: entry.amountMinor,
      expectedDate: entry.expectedDate,
      note: "",
      depositFundId: fund.id,
      linkKey: "invoice:forged",
      sitePaidOn: "2026-01-01",
    });
    expect(res.status).toBe(200);
    expect(res.body.expected).toMatchObject({
      depositFundId: fund.id,
      linkKey: "stage:q1:balance",
      sitePaidOn: "",
    });
    const typed = await call({
      action: "saveExpected",
      source: "Typed",
      amountMinor: 100,
      expectedDate: "",
      note: "",
      depositFundId: "",
      linkKey: "stage:q1:deposit",
      link: { type: "stage" },
    });
    expect(typed.body.expected).toMatchObject({
      linkKey: "",
      link: null,
      currency: "GHS",
      foreignMinor: null,
      sitePaidOn: "",
    });
  });

  async function handTyped(call, fields = {}) {
    const res = await call({
      action: "saveExpected",
      source: "West Africa balance",
      amountMinor: 750_000,
      expectedDate: "2027-01-10",
      note: "chased by phone",
      depositFundId: "",
      ...fields,
    });
    return res.body.expected;
  }

  it("links a hand-typed entry: her fund, date and note stay, the imported one goes", async () => {
    const { repo, sync, call } = syncSetup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    const hers = await handTyped(call, { depositFundId: rent.id });
    await sync();
    const res = await call({
      action: "linkExpected",
      id: hers.id,
      importedId: "cp-stage-q1-balance",
    });
    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe("cp-stage-q1-balance");
    const all = await entries(repo);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      id: hers.id,
      depositFundId: rent.id,
      expectedDate: "2027-01-10",
      note: "chased by phone",
      amountMinor: 800_000,
      linkKey: "stage:q1:balance",
      currency: "GHS",
    });
    // Sync matches on the link, so the imported entry never comes back.
    expect((await sync()).body).toEqual({ created: 0, updated: 0 });
    expect(await entries(repo)).toHaveLength(1);
  });

  it("keeps her cedi amount when linking to a USD payment", async () => {
    const { repo, sync, call } = syncSetup({ quotes: [quote({ currency: "USD" })] });
    const hers = await handTyped(call);
    await sync();
    await call({ action: "linkExpected", id: hers.id, importedId: "cp-stage-q1-balance" });
    expect((await entries(repo))[0]).toMatchObject({
      amountMinor: 750_000,
      currency: "USD",
      foreignMinor: 800_000,
    });
  });

  it("refuses to link a linked, received or cancelled entry on either side", async () => {
    const { sync, call } = syncSetup({
      quotes: [
        quote(),
        quote({
          id: "q2",
          quoteNumber: "Q-2026-0004",
          schedule: [{ id: "full", label: "Full", percent: 100 }],
        }),
      ],
    });
    const hers = await handTyped(call);
    const other = await handTyped(call, { source: "Other" });
    await sync();
    const link = (id, importedId) => call({ action: "linkExpected", id, importedId });
    expect((await link(hers.id, other.id)).status).toBe(409);
    expect((await link("cp-stage-q1-balance", "cp-stage-q2-full")).status).toBe(409);
    await call({ action: "setExpectedStatus", id: "cp-stage-q2-full", status: "cancelled" });
    expect((await link(hers.id, "cp-stage-q2-full")).status).toBe(409);
    await call({ action: "setExpectedStatus", id: other.id, status: "cancelled" });
    expect((await link(other.id, "cp-stage-q1-balance")).status).toBe(409);
    expect((await link(hers.id, "missing")).status).toBe(404);
  });

  it("refuses to link to an entry she typed herself, even once it is linked", async () => {
    const { sync, call } = syncSetup();
    const first = await handTyped(call);
    const second = await handTyped(call, { source: "Second" });
    await sync();
    await call({ action: "linkExpected", id: first.id, importedId: "cp-stage-q1-balance" });
    const res = await call({ action: "linkExpected", id: second.id, importedId: first.id });
    expect(res.status).toBe(409);
  });

  function inv(fields = {}) {
    return {
      id: "i1",
      invoiceNumber: "INV-2026-0007",
      clientName: "Ama",
      status: "sent",
      currency: "GHS",
      total: 1000,
      dueDate: "2026-12-20",
      updatedAt: "2026-12-01T00:00:00Z",
      ...fields,
    };
  }

  it("keeps an imported invoice's amount in step with the site until she changes it", async () => {
    const { repo, site, sync, call } = syncSetup({ quotes: [], payments: [], invoices: [inv()] });
    await sync();
    site.invoices = [inv({ total: 800 })];
    await sync();
    let entry = (await entries(repo))[0];
    expect(entry).toMatchObject({ amountMinor: 80_000, siteAmountMinor: 80_000 });
    await call({
      action: "saveExpected",
      id: entry.id,
      source: entry.source,
      amountMinor: 90_000,
      expectedDate: entry.expectedDate,
      note: "",
      depositFundId: "",
    });
    site.invoices = [inv({ total: 700 })];
    await sync();
    entry = (await entries(repo))[0];
    expect(entry).toMatchObject({ amountMinor: 90_000, siteAmountMinor: 70_000 });
  });

  it("keeps her amount through revisions, even one that matches it", async () => {
    const { repo, site, sync, call } = syncSetup({ quotes: [], payments: [], invoices: [inv()] });
    await sync();
    const entry = (await entries(repo))[0];
    const save = (fields) =>
      call({
        action: "saveExpected",
        id: entry.id,
        source: entry.source,
        amountMinor: 90_000,
        expectedDate: entry.expectedDate,
        note: "",
        depositFundId: "",
        ...fields,
      });
    await save();
    site.invoices = [inv({ total: 900 })];
    await sync();
    // Editing another field keeps her amount hers.
    await save({ note: "phoned" });
    site.invoices = [inv({ total: 800 })];
    await sync();
    expect((await entries(repo))[0]).toMatchObject({
      amountMinor: 90_000,
      siteAmountMinor: 80_000,
      amountSetByOwner: true,
    });
  });

  it("restores an entry it cancelled when the invoice is restored, but not one she cancelled", async () => {
    const { repo, site, sync, call } = syncSetup({
      quotes: [],
      payments: [],
      invoices: [inv(), inv({ id: "i2", invoiceNumber: "INV-2026-0008" })],
    });
    await sync();
    await call({ action: "setExpectedStatus", id: "cp-invoice-i2", status: "cancelled" });
    site.invoices = site.invoices.map((i) => ({ ...i, archivedAt: "2026-12-05T00:00:00Z" }));
    await sync();
    site.invoices = site.invoices.map((i) => ({ ...i, archivedAt: null }));
    await sync();
    const byId = Object.fromEntries((await entries(repo)).map((e) => [e.id, e.status]));
    expect(byId).toEqual({ "cp-invoice-i1": "expected", "cp-invoice-i2": "cancelled" });
  });

  it("brings a restored entry's amount up to date", async () => {
    const { repo, site, sync } = syncSetup({ quotes: [], payments: [], invoices: [inv()] });
    await sync();
    site.invoices = [inv({ archivedAt: "2026-12-05T00:00:00Z" })];
    await sync();
    site.invoices = [inv({ archivedAt: null })];
    site.payments = [
      {
        id: "p1",
        status: "success",
        invoiceNumber: "INV-2026-0007",
        currency: "GHS",
        amount: 300,
        paidAt: "2026-12-06T10:00:00Z",
      },
    ];
    await sync();
    expect((await entries(repo))[0]).toMatchObject({
      status: "expected",
      amountMinor: 70_000,
      siteAmountMinor: 70_000,
    });
  });

  it("cancels an imported invoice once it is archived", async () => {
    const { repo, site, sync } = syncSetup({ quotes: [], payments: [], invoices: [inv()] });
    await sync();
    site.invoices = [inv({ archivedAt: "2026-12-05T00:00:00Z" })];
    await sync();
    expect((await entries(repo))[0].status).toBe("cancelled");
  });

  it("doesn't import an invoice archived before it was ever brought in", async () => {
    const { repo, sync } = syncSetup({
      quotes: [],
      payments: [],
      invoices: [inv({ archivedAt: "2026-12-05T00:00:00Z" })],
    });
    await sync();
    expect(await entries(repo)).toEqual([]);
  });

  it("keeps the link and the site payment after a receive is undone", async () => {
    const { repo, site, sync, call } = syncSetup();
    await sync();
    site.payments = [depositPaid, balancePaid];
    await sync();
    await call({
      action: "receiveExpected",
      id: "cp-stage-q1-balance",
      amountMinor: 800_000,
      date: "2026-12-02",
      depositFundId: "",
    });
    await call({ action: "unreceiveExpected", id: "cp-stage-q1-balance" });
    expect((await entries(repo))[0]).toMatchObject({
      status: "expected",
      linkKey: "stage:q1:balance",
      sitePaidOn: "2026-12-02",
    });
    expect((await sync()).body).toEqual({ created: 0, updated: 0 });
  });

  it("answers 503 and writes nothing when the site can't be read", async () => {
    const { repo, call } = setup({
      source: {
        read: async () => {
          throw new Error("throttled");
        },
      },
    });
    const res = await call({ action: "syncClientPayments" });
    expect(res.status).toBe(503);
    expect(await entries(repo)).toEqual([]);
  });
});

describe("the day's cedi rates", () => {
  // The provider's 5 Nov snapshot, published 00:02 UTC; the next is due 00:02 on 6 Nov.
  const snapshot = (day, extra = {}) => ({
    result: "success",
    time_last_update_unix: Date.parse(`${day}T00:02:00Z`) / 1000,
    time_next_update_unix: Date.parse(`${day}T00:02:00Z`) / 1000 + 86400,
    rates: { USD: 1, GHS: 12, GBP: 0.8, EUR: 0.9 },
    ...extra,
  });
  const ratesBody = snapshot("2026-11-05");
  const answering = (body) => vi.fn(async () => ({ ok: true, json: async () => body }));

  it("fetches today's rates once on the first load of the day, and keeps them", async () => {
    const fetch = answering(ratesBody);
    const { call } = setup({ fetch });
    const first = (await call({ action: "list" })).body;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(first.rates).toEqual([
      expect.objectContaining({ id: "rate-2026-11-05", day: "2026-11-05", usd: 12, gbp: 15 }),
    ]);
    const second = (await call({ action: "list" })).body;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(second.rates).toHaveLength(1);
  });

  it("still loads, with the days it kept, when the source fails or answers nonsense", async () => {
    const kept = {
      id: "rate-2026-11-04",
      scope: "me",
      kind: "rate",
      day: "2026-11-04",
      usd: 11,
      gbp: 14,
      eur: 12,
      source: "https://www.exchangerate-api.com",
      fetchedAt: "2026-11-04T08:00:00.000Z",
    };
    for (const fetch of [
      vi.fn(async () => {
        throw new Error("down");
      }),
      vi.fn(async () => ({ ok: false })),
      answering({ result: "success", rates: { GHS: 0 } }),
    ]) {
      const { call, repo } = setup({ fetch, docs: [kept] });
      const res = await call({ action: "list" });
      expect(res.status).toBe(200);
      expect(res.body.rates.map((r) => r.day)).toEqual(["2026-11-04"]);
      expect((await repo.read()).docs.filter((d) => d.kind === "rate")).toHaveLength(1);
    }
  });

  it("after a failed fetch, waits 15 minutes before asking the source again", async () => {
    const fetch = vi.fn(async () => {
      throw new Error("down");
    });
    const rateCooldown = { until: 0 };
    const { call } = setup({ fetch, rateCooldown });
    await call({ action: "list" });
    await call({ action: "list" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(rateCooldown.until).toBe(NOW.getTime() + 15 * 60 * 1000);
    // Once the pause is over, the next load tries again.
    rateCooldown.until = NOW.getTime() - 1;
    await call({ action: "list" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the rates outside the ledger version, so an open form still saves", async () => {
    const { call } = setup({ fetch: answering(ratesBody) });
    // The load that stores today's rate hands back the version the form uses.
    const loaded = (await call({ action: "list" })).body;
    const saved = await call({
      action: "saveFund",
      name: "Rent",
      group: "rent",
      version: loaded.version,
    });
    expect(saved.status).toBe(200);
  });

  it("keeps a snapshot under the provider's day, and fetches again once its next one is due", async () => {
    // Opened at 00:01 on 6 Nov: the provider still serves 5 Nov's rates.
    const fetch = vi.fn(async () => ({ ok: true, json: async () => body }));
    let body = ratesBody;
    const rateCooldown = { until: 0 };
    const early = setup({ fetch, rateCooldown, now: new Date("2026-11-06T00:01:00.000Z") });
    const first = (await early.call({ action: "list" })).body;
    expect(first.rates.map((r) => r.day)).toEqual(["2026-11-05"]);
    // Before the provider's next update, loads don't ask again.
    await early.call({ action: "list" });
    expect(fetch).toHaveBeenCalledTimes(1);
    // At noon the 6 Nov snapshot is out: the next load fetches and keeps it.
    body = snapshot("2026-11-06");
    const later = setup({
      fetch,
      rateCooldown,
      repo: early.repo,
      now: new Date("2026-11-06T12:00:00.000Z"),
    });
    const second = (await later.call({ action: "list" })).body;
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(second.rates.map((r) => r.day)).toEqual(["2026-11-05", "2026-11-06"]);
  });

  it("when the provider is late, waits 15 minutes before asking again", async () => {
    // 5 Nov's snapshot said the next was due at 00:02 on 6 Nov, but at noon it's still 5 Nov's.
    const fetch = answering(ratesBody);
    const rateCooldown = { until: 0 };
    const first = setup({ fetch, now: new Date("2026-11-05T09:00:00.000Z") });
    await first.call({ action: "list" });
    const late = setup({
      fetch,
      rateCooldown,
      repo: first.repo,
      now: new Date("2026-11-06T12:00:00.000Z"),
    });
    const res = (await late.call({ action: "list" })).body;
    expect(res.rates.map((r) => r.day)).toEqual(["2026-11-05"]);
    await late.call({ action: "list" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(rateCooldown.until).toBe(Date.parse("2026-11-06T12:00:00.000Z") + 15 * 60 * 1000);
  });

  it("sorts the kept days oldest first and returns at most the last 120", async () => {
    const days = Array.from({ length: 130 }, (_, i) => {
      const day = new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10);
      return {
        id: `rate-${day}`,
        scope: "me",
        kind: "rate",
        day,
        usd: 11,
        gbp: 14,
        eur: 12,
        source: "x",
        fetchedAt: "x",
      };
    });
    const { call } = setup({ docs: days.reverse() });
    const { rates } = (await call({ action: "list" })).body;
    expect(rates).toHaveLength(120);
    expect(rates[0].day < rates[119].day).toBe(true);
    expect(rates[119].day).toBe("2026-10-08");
  });
});

describe("the payday brief", () => {
  const ON = { enabled: true, off: false, apiKey: "k", model: "gpt-test", cap: 3 };
  const base = {
    scope: "me",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  };
  const ledger = () => [
    {
      ...base,
      id: "profile",
      kind: "profile",
      salaries: [{ from: "2026-01", amountMinor: 900000 }],
      payday: 25,
      savingsSharePct: 10,
      emergencyMonths: 3,
      shortTermSharePct: 40,
      startTransportMinor: 60000,
      startUpkeepMinor: 150000,
      transportCategory: "Transport",
      rentFundId: "",
      shortTermFundId: "",
      longTermFundId: "",
    },
  ];
  const answer = {
    split: "Rent first, then the rest.",
    pots: [],
    learn: [],
    cedi: "Steady.",
  };
  // One fetch for both outside calls: OpenAI gets the brief, the rate source fails.
  const ai = (json = answer) =>
    vi.fn(async (url) => {
      if (!String(url).includes("api.openai.com")) throw new Error("no rates in this test");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "completed",
          output: [
            {
              type: "message",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify(json),
                  annotations: [{ type: "url_citation", url: "https://example.com/r", title: "r" }],
                },
              ],
            },
          ],
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      };
    });
  const aiCalls = (fetch) =>
    fetch.mock.calls.filter(([url]) => String(url).includes("api.openai.com")).length;

  it("writes a brief by hand, keeps it, and says how many are left", async () => {
    const fetch = ai();
    const { call } = setup({ docs: ledger(), fetch, brief: ON });
    const res = await call({ action: "writeBrief" });
    expect(res.status).toBe(200);
    expect(res.body.left).toBe(2);
    expect(res.body.brief).toMatchObject({
      id: "brief-2026-11-1",
      kind: "brief",
      month: "2026-11",
      by: "owner",
      model: "gpt-test",
      split: "Rent first, then the rest.",
      sources: [{ title: "r", uri: "https://example.com/r" }],
    });
    expect(res.body.brief).not.toHaveProperty("suggestionsHtml");
    const listed = (await call({ action: "list" })).body;
    expect(listed.briefs.map((b) => b.id)).toEqual(["brief-2026-11-1"]);
    expect(listed.briefsLeft).toBe(2);
    expect(listed.briefSetup).toBeNull();
  });

  it("never tells the AI which banks are hers", async () => {
    const fetch = ai();
    const { call } = setup({ docs: ledger(), fetch, brief: ON });
    const plainFetch = ai();
    const plain = setup({ docs: ledger(), fetch: plainFetch, brief: ON });
    await call({ action: "saveMyBanks", bankIds: ["bog-absa-bank-ghana-ltd"] });
    await call({ action: "writeBrief" });
    await plain.call({ action: "writeBrief" });
    const bodyOf = (f) =>
      f.mock.calls.find(([url]) => String(url).includes("api.openai.com"))[1].body;
    const sent = bodyOf(fetch);
    expect(sent).not.toMatch(/my-banks|bankIds/i);
    // The same request as with no banks set.
    expect(sent).toBe(bodyOf(plainFetch));
  });

  it("tells the AI the split from the monthly money plan when one is in force", async () => {
    const fetch = ai();
    const moneyPlan = {
      ...base,
      id: "moneyplan-2026-11",
      kind: "moneyplan",
      startsOn: "2026-11",
      salaryMinor: 500000,
      pots: [
        {
          id: "market",
          name: "Market",
          role: "upkeep",
          monthlyMinor: 500000,
          location: "cash",
          fundId: "",
          targetMinor: 0,
          dueDate: "",
          everyMonths: 0,
        },
      ],
      raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
      gigRule: { investPct: 70 },
    };
    const { call } = setup({ docs: [...ledger(), moneyPlan], fetch, brief: ON });
    expect((await call({ action: "writeBrief" })).status).toBe(200);
    const sent = fetch.mock.calls.find(([url]) => String(url).includes("api.openai.com"))[1].body;
    const text = JSON.parse(sent).input[0].content;
    const facts = text.match(/facts \(amounts in GH₵\): (.*)\n/)[1];
    expect(JSON.parse(facts)).toMatchObject({
      salaryCedis: 5000,
      split: [
        { line: "upkeep", cedis: 5000 },
        { line: "shortTerm", cedis: 0 },
        { line: "longTerm", cedis: 0 },
      ],
    });
  });

  it("names a brief written after payday for the payday its split is for", async () => {
    // 26 Nov, the day after a 25th payday: the split shown is December's.
    const { call } = setup({
      docs: ledger(),
      fetch: ai(),
      brief: ON,
      now: new Date("2026-11-26T09:00:00.000Z"),
    });
    const { brief } = (await call({ action: "writeBrief" })).body;
    expect(brief.month).toBe("2026-11");
    expect(brief.planMonth).toBe("2026-12");
  });

  it("doesn't call the AI when it's off or has no key, and says why", async () => {
    for (const [brief, message] of [
      [{ ...ON, enabled: false, off: true }, "switched off"],
      [{ ...ON, enabled: false, apiKey: "" }, "Add OPENAI_API_KEY"],
    ]) {
      const fetch = ai();
      const { call } = setup({ docs: ledger(), fetch, brief });
      const res = await call({ action: "writeBrief" });
      expect(res.status).toBe(503);
      expect(res.body.error).toContain(message);
      expect(aiCalls(fetch)).toBe(0);
      expect((await call({ action: "list" })).body.briefSetup).toContain(message);
    }
  });

  it("counts a brief before the call, so a failed one still counts", async () => {
    const fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const { call } = setup({ docs: ledger(), fetch, brief: ON });
    expect((await call({ action: "writeBrief" })).status).toBe(502);
    expect((await call({ action: "list" })).body.briefsLeft).toBe(2);
  });

  it("stops at the month's cap without calling the AI", async () => {
    const fetch = ai();
    const { call } = setup({ docs: ledger(), fetch, brief: { ...ON, cap: 2 } });
    await call({ action: "writeBrief" });
    await call({ action: "writeBrief" });
    const res = await call({ action: "writeBrief" });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe(
      "You've had this month's 2 briefs. The next comes on payday next month.",
    );
    expect(aiCalls(fetch)).toBe(2);
  });

  it("lets at most the briefs left reach the AI when presses come at once", async () => {
    const fetch = ai();
    const { call } = setup({ docs: ledger(), fetch, brief: ON });
    await call({ action: "writeBrief" });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call({ action: "writeBrief" })),
    );
    expect(aiCalls(fetch)).toBeLessThanOrEqual(3);
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(2);
    expect((await call({ action: "list" })).body.briefsLeft).toBeGreaterThanOrEqual(0);
  });

  it("asks for the plan first when there is none", async () => {
    const fetch = ai();
    const { call } = setup({ fetch, brief: ON });
    const res = await call({ action: "writeBrief" });
    expect(res.status).toBe(400);
    expect(aiCalls(fetch)).toBe(0);
  });
});

describe("her banks", () => {
  const absa = "bog-absa-bank-ghana-ltd";
  const stanbic = "bog-stanbic-bank-ghana-limited";

  it("saves her banks in her order and lists them", async () => {
    const { call } = setup();
    const res = await call({ action: "saveMyBanks", bankIds: [absa, stanbic] });
    expect(res.status).toBe(200);
    expect(res.body.myBanks).toEqual([absa, stanbic]);
    expect((await call({ action: "list" })).body.myBanks).toEqual([absa, stanbic]);
    await call({ action: "saveMyBanks", bankIds: [stanbic, absa] });
    expect((await call({ action: "list" })).body.myBanks).toEqual([stanbic, absa]);
  });

  it("takes her own bank that also sells Treasury bills", async () => {
    const { call } = setup();
    const saved = await call({
      action: "saveInstitution",
      name: "My bank",
      regulator: "BoG",
      kinds: ["fixed_deposit", "tbill"],
      url: "https://example.org",
    });
    const id = saved.body.institution.id;
    const res = await call({ action: "saveMyBanks", bankIds: [id] });
    expect(res.status).toBe(200);
    expect(res.body.myBanks).toEqual([id]);
  });

  it("lists none before she sets any", async () => {
    const { call } = setup();
    expect((await call({ action: "list" })).body.myBanks).toEqual([]);
  });

  it.each([
    [["bog-treasury"], "not a bank"],
    [["sec-petra-securities-limited"], "not BoG"],
    [["nope"], "unknown"],
    [[absa, absa], "duplicate"],
    [
      [
        absa,
        stanbic,
        "bog-access-bank-ghana-plc",
        "bog-agricultural-development-bank-plc",
        "bog-bank-of-africa-ghana-limited",
        "bog-consolidated-bank-ghana-limited",
      ],
      "more than 5",
    ],
    ["bog-absa-bank-ghana-ltd", "not an array"],
  ])("refuses %j (%s)", async (bankIds) => {
    const { call } = setup();
    expect((await call({ action: "saveMyBanks", bankIds })).status).toBe(400);
  });

  it("says how many banks it takes", async () => {
    const { call } = setup();
    const six = [
      absa,
      stanbic,
      "bog-access-bank-ghana-plc",
      "bog-agricultural-development-bank-plc",
      "bog-bank-of-africa-ghana-limited",
      "bog-consolidated-bank-ghana-limited",
    ];
    const res = await call({ action: "saveMyBanks", bankIds: six });
    expect(res.body.error).toBe("Choose up to 5 banks.");
  });

  it("drops a bank she later removed from the list", async () => {
    const { call } = setup();
    await call({ action: "saveMyBanks", bankIds: [absa, stanbic] });
    await call({ action: "deleteInstitution", id: stanbic });
    expect((await call({ action: "list" })).body.myBanks).toEqual([absa]);
  });

  it("refuses a stale version", async () => {
    const { call } = setup();
    const res = await call({ action: "saveMyBanks", bankIds: [absa], version: '"old"' });
    expect(res.status).toBe(409);
  });
});

describe("the brief's licensed institutions", () => {
  const mine = {
    name: "My credit union",
    regulator: "BoG",
    kinds: ["fixed_deposit"],
    url: "https://example.org",
  };

  it("adds her own, lists them with the seed, and removes them", async () => {
    const { call } = setup();
    const saved = await call({ action: "saveInstitution", ...mine });
    expect(saved.status).toBe(200);
    expect(saved.body.institution).toMatchObject({
      kind: "institution",
      ...mine,
      url: "https://example.org/",
    });
    const listed = (await call({ action: "list" })).body.institutions;
    expect(listed).toContainEqual(expect.objectContaining({ name: "My credit union", own: true }));
    const id = saved.body.institution.id;
    expect((await call({ action: "deleteInstitution", id })).status).toBe(200);
    expect((await call({ action: "list" })).body.institutions.some((i) => i.id === id)).toBe(false);
  });

  it("refuses an entry it can't use", async () => {
    const { call } = setup();
    for (const bad of [
      { ...mine, name: "" },
      { ...mine, name: "x".repeat(81) },
      { ...mine, regulator: "FBI" },
      { ...mine, kinds: [] },
      { ...mine, kinds: ["crypto"] },
      { ...mine, url: "http://example.org" },
      { ...mine, url: "javascript:alert(1)" },
    ])
      expect((await call({ action: "saveInstitution", ...bad })).status).toBe(400);
  });

  it("hides a seed entry she removes", async () => {
    const { SEED } = await import("../shared/finance/institutions.js");
    const { call } = setup();
    const seedId = SEED[0].id;
    expect((await call({ action: "deleteInstitution", id: seedId })).status).toBe(200);
    const listed = (await call({ action: "list" })).body.institutions;
    expect(listed.some((i) => i.id === seedId)).toBe(false);
    expect((await call({ action: "deleteInstitution", id: seedId })).status).toBe(404);
  });

  it("refuses a change from a screen that is behind", async () => {
    const { call } = setup();
    const res = await call({ action: "saveInstitution", ...mine, version: '"old"' });
    expect(res.status).toBe(409);
  });
});

describe("bills and utilities", () => {
  const internet = {
    action: "saveBill",
    name: "Internet",
    type: "fixed",
    amountMinor: 25000,
    dueDay: 5,
  };

  it("adds a fixed bill and a prepaid one, and lists them", async () => {
    const { call } = setup();
    const fixed = await call(internet);
    expect(fixed.status).toBe(200);
    expect(fixed.body.bill).toMatchObject({
      kind: "bill",
      scope: "me",
      name: "Internet",
      type: "fixed",
      amountMinor: 25000,
      dueDay: 5,
      // Expenses in the bill's own category pay it; it defaults to the name.
      category: "Internet",
      archived: false,
    });
    const prepaid = await call({
      action: "saveBill",
      name: "ECG prepaid",
      type: "prepaid",
      amountMinor: 30000,
      dueDay: 9,
      category: "Power",
    });
    // A prepaid limit has no due day.
    expect(prepaid.body.bill).toMatchObject({ type: "prepaid", dueDay: 0, category: "Power" });
    const listed = (await call({ action: "list" })).body.bills;
    expect(listed.map((b) => b.name).sort()).toEqual(["ECG prepaid", "Internet"]);
  });

  it("refuses a bill without a name, an amount, a kind or a real due day", async () => {
    const { call } = setup();
    for (const bad of [
      { name: " " },
      { amountMinor: 0 },
      { amountMinor: 12.5 },
      { type: "weekly" },
      { dueDay: 0 },
      { dueDay: 32 },
      { dueDay: 1.5 },
      { category: "x".repeat(41) },
    ]) {
      const res = await call({ ...internet, ...bad });
      expect(res.status).toBe(400);
    }
  });

  it("refuses two active bills paid from one category, or the transport category", async () => {
    const { call, repo } = setup({
      docs: [
        {
          id: "profile",
          kind: "profile",
          scope: "me",
          transportCategory: "Transport",
          createdAt: "x",
          updatedAt: "x",
        },
      ],
    });
    await call(internet);
    const twin = await call({ ...internet, name: "Fibre", category: " internet " });
    expect(twin.status).toBe(409);
    expect(twin.body.error).toContain("Internet");
    const ride = await call({ ...internet, name: "Bolt", category: "transport" });
    expect(ride.status).toBe(409);
    // An archived bill's category is free again.
    const old = (await repo.read()).docs.find((d) => d.kind === "bill");
    await call({ ...internet, id: old.id, archived: true, expectedUpdatedAt: old.updatedAt });
    expect((await call({ ...internet, name: "Fibre" })).status).toBe(200);
  });

  it("changes a bill, unless it changed since the form opened", async () => {
    const { call } = setup({ ticking: true });
    const { bill } = (await call(internet)).body;
    const changed = await call({
      ...internet,
      id: bill.id,
      amountMinor: 30000,
      expectedUpdatedAt: bill.updatedAt,
    });
    expect(changed.status).toBe(200);
    expect(changed.body.bill).toMatchObject({ id: bill.id, amountMinor: 30000 });
    const stale = await call({ ...internet, id: bill.id, expectedUpdatedAt: bill.updatedAt });
    expect(stale.status).toBe(409);
  });

  it("cuts a long name to fit the category it defaults to, so the bill can be paid", async () => {
    const { call } = setup();
    const name = "Family streaming and cloud storage subscription";
    const { bill } = (await call({ ...internet, name })).body;
    expect(bill.category).toBe(name.slice(0, 40).trim());
    const paid = await call({
      action: "addTxn",
      type: "expense",
      date: "2026-11-05",
      amountMinor: 25000,
      category: bill.category,
    });
    expect(paid.status).toBe(200);
  });

  it("refuses a transport category that an active bill is paid from", async () => {
    const { call } = setup();
    const rent = await makeFund(call, { name: "Rent", group: "rent" });
    await call({ ...internet, name: "Data", category: "Data" });
    const profile = {
      action: "saveProfile",
      salaries: [{ from: "2026-12", amountMinor: 600000 }],
      payday: 25,
      savingsSharePct: 20,
      emergencyMonths: 3,
      shortTermSharePct: 50,
      startTransportMinor: 40000,
      startUpkeepMinor: 150000,
      rentFundId: rent.id,
      shortTermFundId: "",
      longTermFundId: "",
    };
    const clash = await call({ ...profile, transportCategory: " data " });
    expect(clash.status).toBe(409);
    expect(clash.body.error).toContain("Data");
    expect((await call({ ...profile, transportCategory: "Transport" })).status).toBe(200);
  });

  it("deletes a bill and keeps the payments made for it", async () => {
    const { call } = setup();
    const { bill } = (await call(internet)).body;
    await call({
      action: "addTxn",
      type: "expense",
      date: "2026-11-05",
      amountMinor: 25000,
      category: "Internet",
    });
    const res = await call({ action: "deleteBill", id: bill.id });
    expect(res.status).toBe(200);
    const listed = (await call({ action: "list" })).body;
    expect(listed.bills).toEqual([]);
    expect(listed.txns).toHaveLength(1);
    expect((await call({ action: "deleteBill", id: bill.id })).status).toBe(404);
  });
});

describe("goal priority and inflation", () => {
  it("saves a goal's priority and yearly inflation, defaulting to normal and none", async () => {
    const { call } = setup();
    const plain = await makeFund(call, { group: "goal" });
    expect(plain).toMatchObject({ priority: 2, inflationPct: 0 });
    const house = await makeFund(call, {
      name: "House",
      group: "goal",
      priority: 1,
      inflationPct: 5.4,
    });
    expect(house).toMatchObject({ priority: 1, inflationPct: 5.4 });
  });

  it("refuses a priority or inflation outside what the form offers", async () => {
    const { call } = setup();
    for (const fields of [
      { priority: 0 },
      { priority: 4 },
      { priority: "1" },
      { inflationPct: -1 },
      { inflationPct: 30.1 },
      { inflationPct: 5.45 },
      { inflationPct: "5" },
      { inflationPct: Number.NaN },
    ]) {
      const res = await call({ action: "saveFund", name: "Car", group: "goal", ...fields });
      expect(res.status, JSON.stringify(fields)).toBe(400);
    }
  });
});

describe("goal fields: edges", () => {
  it("accepts the edges of what the form offers", async () => {
    const { call } = setup();
    for (const [fields, want] of [
      [{ inflationPct: 0 }, { inflationPct: 0 }],
      [{ inflationPct: 30 }, { inflationPct: 30 }],
      [{ inflationPct: 0.1 }, { inflationPct: 0.1 }],
      [
        { inflationPct: null, priority: 3 },
        { inflationPct: 0, priority: 3 },
      ],
    ]) {
      const res = await call({ action: "saveFund", name: "Car", group: "goal", ...fields });
      expect(res.status, JSON.stringify(fields)).toBe(200);
      expect(res.body.fund).toMatchObject(want);
    }
    for (const priority of [null, 2.5, Infinity]) {
      const res = await call({ action: "saveFund", name: "Car", group: "goal", priority });
      expect(res.status, String(priority)).toBe(400);
    }
  });

  it("keeps priority and inflation to goals", async () => {
    const { call } = setup();
    const wealth = await makeFund(call, { group: "wealth", priority: 1, inflationPct: 5 });
    expect(wealth).toMatchObject({ priority: 2, inflationPct: 0 });
  });

  it("keeps bill reminder records out of the ledger the app loads", async () => {
    const reminder = {
      id: "bill-reminder-internet-2026-11-soon",
      scope: "me",
      kind: "bill-reminder",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      sentAt: NOW.toISOString(),
    };
    const { call } = setup({ docs: [reminder] });
    const res = await call({ action: "list" });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("bill-reminder");
  });
});

describe("recording a payday", () => {
  async function paydaySetup() {
    const s = setup({ ticking: true });
    const rent = await makeFund(s.call, { name: "Rent", group: "rent" });
    const emergency = await makeFund(s.call, { name: "Emergency", group: "emergency" });
    return { ...s, rent, emergency };
  }
  const record = (call, fields) =>
    call({
      action: "recordPayday",
      month: "2026-11",
      date: "2026-11-25",
      amountMinor: 650000,
      ...fields,
    });

  it("records the salary and every deposit in one batch, under the payday's ids", async () => {
    const { call, repo, rent, emergency } = await paydaySetup();
    const res = await record(call, {
      deposits: [
        { fundId: rent.id, amountMinor: 180000 },
        { fundId: emergency.id, amountMinor: 74000 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.txns.map((t) => [t.id, t.type, t.amountMinor, t.fundId])).toEqual([
      ["payday-2026-11", "income", 650000, ""],
      ["payday-2026-11-1", "deposit", 180000, rent.id],
      ["payday-2026-11-2", "deposit", 74000, emergency.id],
    ]);
    expect(res.body.txns[0]).toMatchObject({ category: "Salary", date: "2026-11-25" });
    const { docs } = await repo.read();
    expect(docs.filter((d) => d.kind === "txn")).toHaveLength(3);
  });

  it("records a salary with nothing put into pots", async () => {
    const { call } = await paydaySetup();
    const res = await record(call, { deposits: [] });
    expect(res.status).toBe(200);
    expect(res.body.txns).toHaveLength(1);
  });

  it("refuses the same payday twice, and writes nothing the second time", async () => {
    const { call, repo, rent } = await paydaySetup();
    expect(
      (await record(call, { deposits: [{ fundId: rent.id, amountMinor: 1000 }] })).status,
    ).toBe(200);
    const res = await record(call, { deposits: [] });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already recorded/);
    const { docs } = await repo.read();
    expect(docs.filter((d) => d.kind === "txn")).toHaveLength(2);
  });

  it("refuses a payday when the salary was already entered by hand around that date", async () => {
    const { call, repo } = await paydaySetup();
    const hand = await call({
      action: "addTxn",
      type: "income",
      date: "2026-11-23",
      amountMinor: 650000,
      category: "salary",
      note: "",
    });
    expect(hand.status).toBe(200);
    const res = await record(call, { deposits: [] });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("A salary is already recorded on 2026-11-23. Refresh to see it.");
    const { docs } = await repo.read();
    expect(docs.filter((d) => d.kind === "txn")).toHaveLength(1);
  });

  it("still records a payday when the hand-entered salary is last month's", async () => {
    const { call } = await paydaySetup();
    await call({
      action: "addTxn",
      type: "income",
      date: "2026-10-25",
      amountMinor: 650000,
      category: "Salary",
      note: "",
    });
    expect((await record(call, { deposits: [] })).status).toBe(200);
  });

  it("refuses deposits over the salary, the same fund twice, and an archived fund", async () => {
    const { call, rent, emergency } = await paydaySetup();
    expect(
      (await record(call, { deposits: [{ fundId: rent.id, amountMinor: 650001 }] })).status,
    ).toBe(400);
    expect(
      (
        await record(call, {
          deposits: [
            { fundId: rent.id, amountMinor: 100 },
            { fundId: rent.id, amountMinor: 100 },
          ],
        })
      ).status,
    ).toBe(400);
    await call({ action: "saveFund", ...emergency, id: emergency.id, archived: true });
    const res = await record(call, { deposits: [{ fundId: emergency.id, amountMinor: 100 }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/archived/);
  });

  it("refuses a bad month, date or amount", async () => {
    const { call } = await paydaySetup();
    expect((await record(call, { month: "2026-13", deposits: [] })).status).toBe(400);
    expect((await record(call, { date: "2026-11-31", deposits: [] })).status).toBe(400);
    expect((await record(call, { amountMinor: 0, deposits: [] })).status).toBe(400);
  });

  it("refuses a payday from a screen that is behind the ledger", async () => {
    const { call } = await paydaySetup();
    const res = await record(call, { deposits: [], version: '"old"' });
    expect(res.status).toBe(409);
  });

  it("undoes every part of a payday in one batch, so it can be recorded again", async () => {
    const { call, repo, rent } = await paydaySetup();
    await record(call, { deposits: [{ fundId: rent.id, amountMinor: 1000 }] });
    const res = await call({ action: "undoPayday", month: "2026-11" });
    expect(res.status).toBe(200);
    expect(res.body.deleted.sort()).toEqual(["payday-2026-11", "payday-2026-11-1"]);
    const { docs } = await repo.read();
    expect(docs.filter((d) => d.kind === "txn")).toHaveLength(0);
    expect((await record(call, { deposits: [] })).status).toBe(200);
  });

  it("won't undo a payday whose money a later withdrawal used", async () => {
    const { call, rent } = await paydaySetup();
    await record(call, { deposits: [{ fundId: rent.id, amountMinor: 1000 }] });
    const out = await call({
      action: "addTxn",
      type: "withdrawal",
      date: "2026-11-26",
      amountMinor: 1000,
      fundId: rent.id,
      toFundId: "",
      category: "",
      note: "",
    });
    expect(out.status).toBe(200);
    const res = await call({ action: "undoPayday", month: "2026-11" });
    expect(res.status).toBe(409);
  });

  it("says when there is no payday to undo", async () => {
    const { call } = await paydaySetup();
    expect((await call({ action: "undoPayday", month: "2026-11" })).status).toBe(404);
  });
});

describe("a fund's Held at", () => {
  it("takes any institution name the list allows, up to 80 characters", async () => {
    const { call } = setup();
    const treasury = "Government of Ghana Treasury bills and bonds (via Bank of Ghana)";
    const saved = await call({
      action: "saveFund",
      name: "Bills",
      group: "wealth",
      institution: treasury,
    });
    expect(saved.status).toBe(200);
    const long = await call({
      action: "saveFund",
      name: "Long",
      group: "wealth",
      institution: "x".repeat(81),
    });
    expect(long.status).toBe(400);
  });
});

describe("splitting cash on hand into pots", () => {
  async function cashSetup() {
    const s = setup({ ticking: true });
    const rent = await makeFund(s.call, { name: "Rent", group: "rent" });
    const emergency = await makeFund(s.call, { name: "Emergency", group: "emergency" });
    await s.call({
      action: "addTxn",
      type: "income",
      date: "2026-12-01",
      amountMinor: 241000,
      category: "Salary",
      note: "",
    });
    return { ...s, rent, emergency };
  }
  const split = (call, deposits) => call({ action: "splitCash", date: "2026-12-22", deposits });
  const txnsIn = async (repo) => (await repo.read()).docs.filter((d) => d.kind === "txn");

  it("records one deposit per pot, together", async () => {
    const { call, repo, rent, emergency } = await cashSetup();
    const res = await split(call, [
      { fundId: rent.id, amountMinor: 100000 },
      { fundId: emergency.id, amountMinor: 20000 },
    ]);
    expect(res.status).toBe(200);
    expect(res.body.txns.map((t) => [t.type, t.fundId, t.amountMinor, t.date, t.note])).toEqual([
      ["deposit", rent.id, 100000, "2026-12-22", "Split cash"],
      ["deposit", emergency.id, 20000, "2026-12-22", "Split cash"],
    ]);
    expect(new Set(res.body.txns.map((t) => t.id)).size).toBe(2);
    expect(await txnsIn(repo)).toHaveLength(3);
  });

  it("refuses more than the cash on hand, and writes nothing", async () => {
    const { call, repo, rent, emergency } = await cashSetup();
    const res = await split(call, [
      { fundId: rent.id, amountMinor: 200000 },
      { fundId: emergency.id, amountMinor: 50000 },
    ]);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The pots add up to more than your cash on hand.");
    expect(await txnsIn(repo)).toHaveLength(1);
  });

  it("refuses an empty split and an archived pot", async () => {
    const { call, repo, rent } = await cashSetup();
    expect((await split(call, [])).status).toBe(400);
    await call({ action: "saveFund", ...rent, archived: true, expectedUpdatedAt: rent.updatedAt });
    const res = await split(call, [{ fundId: rent.id, amountMinor: 1000 }]);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/archived/);
    expect(await txnsIn(repo)).toHaveLength(1);
  });
});

describe("money plans", () => {
  const pot = (id, monthlyMinor, fields = {}) => ({
    id,
    name: id,
    role: "upkeep",
    monthlyMinor,
    location: "bank",
    fundId: "",
    targetMinor: 0,
    dueDate: "",
    everyMonths: 0,
    ...fields,
  });
  const plan = (fields = {}) => ({
    action: "saveMoneyPlan",
    startsOn: "2027-01",
    salaryMinor: 500000,
    pots: [pot("rent", 200000, { role: "rent" }), pot("market", 300000, { location: "cash" })],
    raiseRule: { savingsPct: 60, livingPct: 20, personalPct: 20 },
    gigRule: { investPct: 70 },
    ...fields,
  });
  const listed = async (call) => (await call({ action: "list" })).body.moneyPlans;

  it("saves a plan under its starting month and lists it", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Rent", group: "rent" });
    const pots = [
      pot("rent", 200000, {
        role: "rent",
        location: "achieve",
        fundId: fund.id,
        dueDate: "2027-06-30",
        everyMonths: 12,
      }),
      pot("market", 300000, { location: "cash" }),
    ];
    const res = await call(plan({ pots }));
    expect(res.status).toBe(200);
    const { action, ...fields } = plan({ pots });
    expect(action).toBe("saveMoneyPlan");
    expect(res.body.moneyPlan).toMatchObject({
      id: "moneyplan-2027-01",
      kind: "moneyplan",
      scope: "me",
      ...fields,
    });
    expect(await listed(call)).toEqual([res.body.moneyPlan]);
  });

  it("defaults the raise and gig rules", async () => {
    const { call } = setup();
    const res = await call(plan({ raiseRule: undefined, gigRule: undefined }));
    expect(res.body.moneyPlan).toMatchObject({
      raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
      gigRule: { investPct: 50 },
    });
  });

  it("replaces the plan saved again for the same month", async () => {
    const { call } = setup({ ticking: true });
    const first = (await call(plan())).body.moneyPlan;
    const res = await call(
      plan({
        salaryMinor: 600000,
        pots: [pot("market", 600000)],
        expectedUpdatedAt: first.updatedAt,
      }),
    );
    expect(res.status).toBe(200);
    const all = await listed(call);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: first.id, salaryMinor: 600000 });
    expect(all[0].createdAt).toBe(first.createdAt);
  });

  it("refuses a form that saw no plan, or an older one", async () => {
    const { call } = setup({ ticking: true });
    const first = (await call(plan({ expectNew: true }))).body.moneyPlan;
    expect((await call(plan({ expectNew: true }))).status).toBe(409);
    expect((await call(plan())).status).toBe(200);
    expect((await call(plan({ expectedUpdatedAt: first.updatedAt }))).status).toBe(409);
  });

  it("names both amounts when the pots don't add up to the salary", async () => {
    const { call } = setup();
    const res = await call(plan({ pots: [pot("market", 450050)] }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The pots add up to GH₵ 4,500.50 but the salary is GH₵ 5,000.00.");
    expect(await listed(call)).toEqual([]);
  });

  it("refuses a pot paid into a fund that doesn't exist", async () => {
    const { call } = setup();
    const res = await call(plan({ pots: [pot("gas", 500000, { fundId: "nope" })] }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("A pot points at a fund that doesn't exist.");
  });

  it("pays into at most 12 funds, as a payday takes at most 12 deposits", async () => {
    const { call } = setup();
    const thirteen = Array.from({ length: 13 }, (_, i) =>
      pot(`p${i}`, i === 0 ? 500000 : 0, { role: "goal", fundId: `fund-${i}` }),
    );
    const res = await call(plan({ pots: thirteen }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("A plan can pay into at most 12 funds.");

    // Pots sharing a fund count it once.
    const fund = await makeFund(call, { name: "Gas", group: "goal" });
    const shared = thirteen.map((p) => ({ ...p, fundId: fund.id }));
    expect((await call(plan({ pots: shared }))).status).toBe(200);
  });

  it("refuses two pots with the same id", async () => {
    const { call } = setup();
    const res = await call(plan({ pots: [pot("gas", 200000), pot("gas", 300000)] }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("gas");
  });

  it("refuses raise percentages that don't add up to 100", async () => {
    const { call } = setup();
    const res = await call(plan({ raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 10 } }));
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("100");
  });

  it("keeps the gig invest share between 50 and 100", async () => {
    const { call } = setup();
    for (const investPct of [40, 101, 55.5])
      expect((await call(plan({ gigRule: { investPct } }))).status).toBe(400);
  });

  it("refuses values outside a plan's limits", async () => {
    const { call } = setup();
    const one = (fields) => ({ pots: [pot("market", 500000, fields)] });
    const bad = [
      { startsOn: "2027-13" },
      { salaryMinor: 0, pots: [pot("market", 0)] },
      { pots: [] },
      { pots: Array.from({ length: 31 }, (_, i) => pot(`p${i}`, i === 0 ? 500000 : 0)) },
      one({ id: "Not A Slug" }),
      one({ name: " " }),
      one({ name: "x".repeat(61) }),
      one({ role: "fun" }),
      one({ location: "mattress" }),
      one({ targetMinor: -1 }),
      one({ dueDate: "2027-02-30" }),
      one({ everyMonths: 25 }),
    ];
    for (const fields of bad) expect((await call(plan(fields))).status).toBe(400);
  });

  it("keeps a fund that a plan pays into", async () => {
    const { call } = setup();
    const fund = await makeFund(call, { name: "Gas", group: "goal" });
    await call(plan({ pots: [pot("gas", 500000, { role: "goal", fundId: fund.id })] }));
    const res = await call({ action: "deleteFund", id: fund.id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe(
      "This fund has history or is used in a budget, money plan or your plan settings. Archive it instead.",
    );
  });

  it("deletes a plan", async () => {
    const { call } = setup();
    const saved = (await call(plan())).body.moneyPlan;
    const res = await call({ action: "deleteMoneyPlan", id: saved.id });
    expect(res.body).toEqual({ deleted: saved.id });
    expect(await listed(call)).toEqual([]);
    expect((await call({ action: "deleteMoneyPlan", id: saved.id })).status).toBe(404);
  });
});
