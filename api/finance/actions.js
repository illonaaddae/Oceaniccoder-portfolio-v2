// The /api/finance actions. Each takes (repo, input, now) and returns the
// response body. Validation lives in shared/finance/model.js; the ledger
// checks need every record, so each write starts from one full read (the
// whole personal ledger is a few thousand small documents at most) and hands
// the version from that read to repo.write, which refuses the write if any
// other write landed in between.
//
// Every write also carries `version`, the ledger version the client's screen
// was loaded from (list returns it). A write from a screen that is behind the
// ledger is refused before anything is checked: the client sends whole
// records, such as a fund with every field, so a stale screen would otherwise
// put old values back over newer ones.
//
// An edit form that replaces a record also sends `expectedUpdatedAt`, the
// record's `updatedAt` when the form opened. The form keeps its values across
// a reload, so after Refresh its `version` is current while its values may
// not be; a record that changed since the form opened is refused. Only that
// record is compared, so a write elsewhere in the ledger never blocks the save.

const { HttpError } = require("../shared/http");
const Rates = require("../shared/finance/rates");
const M = require("../shared/finance/model");
const { stamp } = require("../shared/finance/repo");
const { readForWrite: readVersioned, STALE, CONFLICT } = require("../shared/personal");
const { clientPaymentsFrom, entryIdFor } = require("../shared/finance/clientPayments");
const I = require("../shared/finance/institutions");
const { writeBriefFor, briefsFor, notSetUp } = require("../shared/finance/briefRun");

/** Fields that only sync and linking set; an entry the owner typed has these. */
const UNLINKED = {
  linkKey: "",
  link: null,
  currency: "GHS",
  foreignMinor: null,
  sitePaidOn: "",
  siteAmountMinor: null,
};

function byKind(docs) {
  const out = {
    funds: [],
    txns: [],
    budgets: [],
    expected: [],
    profile: null,
    plans: [],
    rates: [],
    bills: [],
    moneyPlans: [],
  };
  for (const d of docs) {
    if (d.kind === "fund") out.funds.push(d);
    else if (d.kind === "txn") out.txns.push(d);
    else if (d.kind === "budget") out.budgets.push(d);
    else if (d.kind === "expected") out.expected.push(d);
    else if (d.kind === "profile") out.profile = d;
    else if (d.kind === "plan") out.plans.push(d);
    else if (d.kind === "rate") out.rates.push(d);
    else if (d.kind === "bill") out.bills.push(d);
    else if (d.kind === "moneyplan") out.moneyPlans.push(d);
  }
  return out;
}

function findOrThrow(docs, kind, id) {
  const doc = docs.find((d) => d.kind === kind && d.id === id);
  if (!doc) throw new HttpError(404, "That record no longer exists. Refresh and try again.");
  return doc;
}

/** Refuses replacing a record that changed since the edit form opened on it. */
function checkUnchanged(existing, opened) {
  if (opened !== null && existing?.updatedAt !== opened)
    throw new HttpError(409, "This changed since you opened it. Cancel and open it again.");
}

/** Every replace goes through here, so `updatedAt` moves on every change. */
function touch(doc, fields, now) {
  return { ...doc, ...fields, updatedAt: now.toISOString() };
}

/** The ledger for a write, refused when it isn't the one the client loaded. */
function readForWrite(repo, input) {
  return readVersioned(repo, input, "ledger");
}

/**
 * Every record, plus the kept days of cedi rates (oldest first). A load after
 * the newest kept snapshot's `nextUpdateAt` (or with none kept) fetches the
 * provider's current one and keeps it. The rate is written on its own etag,
 * outside the version, so it never makes an open form stale; a failed fetch
 * just leaves the days already kept.
 */
async function list(repo, _input, now = new Date(), deps = {}) {
  const { docs, version } = await repo.read();
  const out = byKind(docs);
  out.rates.sort((a, b) => a.day.localeCompare(b.day));
  const newest = out.rates[out.rates.length - 1];
  if (deps.fetch && newSnapshotDue(newest, now)) {
    const rate = await fetchSnapshot(repo, deps, newest, now);
    if (rate) out.rates.push(rate);
  }
  out.rates = out.rates.slice(-Rates.KEPT_DAYS);
  const config = deps.briefConfig ? deps.briefConfig() : null;
  const briefs = config ? briefsFor(docs, config, now) : { briefs: [], briefsLeft: 0 };
  return {
    ...out,
    ...briefs,
    briefSetup: config ? notSetUp(config) : "The brief isn't set up.",
    institutions: I.allowList(docs),
    myBanks: myBanksIn(docs),
    version,
  };
}

/** Whether the provider should have published after the newest kept snapshot. */
function newSnapshotDue(newest, now) {
  if (!newest) return true;
  const due = Date.parse(newest.nextUpdateAt);
  return Number.isFinite(due) ? now.getTime() >= due : newest.day < now.toISOString().slice(0, 10);
}

/**
 * The provider's new snapshot, kept, or null. After a failure, or when the
 * provider is late and still serves the snapshot already kept, this instance
 * doesn't ask again for a while (`deps.rateCooldown`), so a slow or late
 * source doesn't slow every load and every save's reload.
 */
async function fetchSnapshot(repo, deps, newest, now) {
  const cooldown = deps.rateCooldown;
  if (cooldown && now.getTime() < cooldown.until) return null;
  const pause = () => {
    if (cooldown) cooldown.until = now.getTime() + Rates.COOLDOWN_MS;
  };
  let rate;
  try {
    rate = stamp(Rates.parseRates(await Rates.fetchRates(deps), now), now);
  } catch (err) {
    pause();
    deps.log?.warn?.(`finance.rates fetch failed: ${err.message}`);
    return null;
  }
  if (newest && rate.day <= newest.day) {
    pause();
    return null;
  }
  try {
    await repo.swap(rate, null);
  } catch (err) {
    // Another load stored this snapshot first: theirs and ours are the same.
    if (err.status !== 409) deps.log?.warn?.(`finance.rates store failed: ${err.message}`);
  }
  return rate;
}

async function saveFund(repo, input, now) {
  const fields = M.parseFund(input);
  const opened = M.openedAt(input.expectedUpdatedAt);
  const { docs, version } = await readForWrite(repo, input);
  if (!input.id) {
    const fund = stamp({ kind: "fund", ...fields }, now);
    await repo.write({ create: [fund] }, version);
    return { fund };
  }
  const existing = findOrThrow(docs, "fund", M.id(input.id, "Fund"));
  checkUnchanged(existing, opened);
  const { txns } = byKind(docs);
  const hasHistory = txns.some((t) => t.fundId === existing.id || t.toFundId === existing.id);
  // A fund's group decides which totals its past counts in (saved to wealth,
  // savings rate, streak), so changing it would rewrite history.
  if (fields.group !== existing.group && hasHistory)
    throw new HttpError(
      409,
      "This fund has history, so its kind can't change. Create a new fund instead.",
    );
  // Archived funds drop out of the cards and projections; with money still in
  // them the totals on screen would disagree.
  const balance = M.fundBalances(txns).get(existing.id) ?? 0;
  if (fields.archived && !existing.archived && balance !== 0)
    throw new HttpError(409, "Move the money out of this fund before archiving it.");
  const fund = touch(existing, fields, now);
  await repo.write({ replace: [fund] }, version);
  return { fund };
}

const sameCategory = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Adds a bill or changes one. Two active bills can't share a category, and
 * none can use the transport category: the plan would count that spending twice.
 */
async function saveBill(repo, input, now) {
  const fields = M.parseBill(input);
  const opened = M.openedAt(input.expectedUpdatedAt);
  const { docs, version } = await readForWrite(repo, input);
  const { bills, profile } = byKind(docs);
  const existing = input.id ? findOrThrow(docs, "bill", M.id(input.id, "Bill")) : null;
  if (existing) checkUnchanged(existing, opened);
  if (!fields.archived) {
    const twin = bills.find(
      (b) => b.id !== existing?.id && !b.archived && sameCategory(b.category, fields.category),
    );
    if (twin)
      throw new HttpError(
        409,
        `${twin.name} is already paid from the category "${twin.category}". Pick another category.`,
      );
    if (profile && sameCategory(profile.transportCategory ?? "", fields.category))
      throw new HttpError(
        409,
        "That's your transport category, which the plan counts as transport. Pick another category.",
      );
  }
  if (!existing) {
    const bill = stamp({ kind: "bill", ...fields }, now);
    await repo.write({ create: [bill] }, version);
    return { bill };
  }
  const bill = touch(existing, fields, now);
  await repo.write({ replace: [bill] }, version);
  return { bill };
}

/** Deletes a bill. Its payments are ordinary expenses and stay. */
async function deleteBill(repo, input) {
  const billId = M.id(input.id, "Bill");
  const { docs, version } = await readForWrite(repo, input);
  findOrThrow(docs, "bill", billId);
  await repo.write({ remove: [billId] }, version);
  return { deleted: billId };
}

async function deleteFund(repo, input) {
  const fundId = M.id(input.id, "Fund");
  const { docs, version } = await readForWrite(repo, input);
  findOrThrow(docs, "fund", fundId);
  const used = docs.some(
    (d) =>
      (d.kind === "txn" && (d.fundId === fundId || d.toFundId === fundId)) ||
      (d.kind === "budget" && d.lines.some((l) => l.fundId === fundId)) ||
      (d.kind === "moneyplan" && d.pots.some((p) => p.fundId === fundId)) ||
      (d.kind === "expected" && d.depositFundId === fundId) ||
      (d.kind === "profile" &&
        [d.rentFundId, d.shortTermFundId, d.longTermFundId].includes(fundId)),
  );
  if (used)
    throw new HttpError(
      409,
      "This fund has history or is used in a budget, money plan or your plan settings. Archive it instead.",
    );
  await repo.write({ remove: [fundId] }, version);
  return { deleted: fundId };
}

async function addTxn(repo, input, now) {
  const parsed = M.parseTxn(input);
  const { docs, version } = await readForWrite(repo, input);
  const { funds, txns } = byKind(docs);
  M.checkTxnAgainstLedger(parsed, funds, txns);
  const txn = stamp({ kind: "txn", ...parsed }, now);
  await repo.write({ create: [txn] }, version);
  return { txn };
}

async function deleteTxn(repo, input, now) {
  const txnId = M.id(input.id, "Transaction");
  const { docs, version } = await readForWrite(repo, input);
  const txn = findOrThrow(docs, "txn", txnId);
  const { funds, txns, expected } = byKind(docs);
  if (expected.some((e) => e.receivedTxnIds?.includes(txnId)))
    throw new HttpError(
      409,
      "This came from a received payment. Use Undo on it under Expected instead.",
    );
  M.checkDeleteTouchesNoArchivedFund([txn], funds);
  M.checkDeleteAgainstLedger([txn.id], txns);
  // A rent payment rolled its fund's goal a year ahead; deleting it puts the
  // goal back, unless she has changed the goal since.
  const rolled = txn.rentRollover;
  const fund = rolled && funds.find((f) => f.id === txn.fundId);
  const replace =
    fund && fund.targetDate === rolled.toDate && fund.targetMinor === rolled.toTargetMinor
      ? [touch(fund, { targetDate: rolled.fromDate, targetMinor: rolled.fromTargetMinor }, now)]
      : [];
  await repo.write({ remove: [txnId], replace }, version);
  return { deleted: txnId };
}

/** One budget per starting month; saving the same month again replaces it. */
async function saveBudget(repo, input, now) {
  const fields = M.parseBudget(input);
  const opened = M.openedAt(input.expectedUpdatedAt);
  const expectNew = M.expectsNew(input.expectNew);
  const { docs, version } = await readForWrite(repo, input);
  const { funds, budgets } = byKind(docs);
  const fundIds = new Set(funds.map((f) => f.id));
  if (fields.lines.some((l) => l.fundId && !fundIds.has(l.fundId)))
    throw new HttpError(400, "A budget line points at a fund that doesn't exist.");
  const existing = budgets.find((b) => b.month === fields.month);
  // An editor opened on a plan that has since been deleted is refused too, and
  // so is one that saw no plan for this month when another screen has saved one.
  checkUnchanged(existing, opened);
  if (expectNew && existing)
    throw new HttpError(409, "This changed since you opened it. Cancel and open it again.");
  if (existing) {
    const budget = touch(existing, fields, now);
    await repo.write({ replace: [budget] }, version);
    return { budget };
  }
  const budget = stamp({ kind: "budget", ...fields }, now);
  await repo.write({ create: [budget] }, version);
  return { budget };
}

async function deleteBudget(repo, input) {
  const budgetId = M.id(input.id, "Budget");
  const { docs, version } = await readForWrite(repo, input);
  findOrThrow(docs, "budget", budgetId);
  await repo.write({ remove: [budgetId] }, version);
  return { deleted: budgetId };
}

/** One money plan per starting month; saving the same month again replaces it. */
async function saveMoneyPlan(repo, input, now) {
  const fields = M.parseMoneyPlan(input);
  const opened = M.openedAt(input.expectedUpdatedAt);
  const expectNew = M.expectsNew(input.expectNew);
  const { docs, version } = await readForWrite(repo, input);
  const { funds, moneyPlans } = byKind(docs);
  const fundIds = new Set(funds.map((f) => f.id));
  if (fields.pots.some((p) => p.fundId && !fundIds.has(p.fundId)))
    throw new HttpError(400, "A pot points at a fund that doesn't exist.");
  const planId = `moneyplan-${fields.startsOn}`;
  const existing = moneyPlans.find((p) => p.id === planId);
  checkUnchanged(existing, opened);
  if (expectNew && existing)
    throw new HttpError(409, "This changed since you opened it. Cancel and open it again.");
  const moneyPlan = await saveSingle(
    repo,
    docs,
    version,
    existing,
    { id: planId, kind: "moneyplan", ...fields },
    now,
  );
  return { moneyPlan };
}

async function deleteMoneyPlan(repo, input) {
  const planId = M.id(input.id, "Money plan");
  const { docs, version } = await readForWrite(repo, input);
  findOrThrow(docs, "moneyplan", planId);
  await repo.write({ remove: [planId] }, version);
  return { deleted: planId };
}

async function saveExpected(repo, input, now) {
  const depositFundId = input.depositFundId ? M.id(input.depositFundId, "Fund") : "";
  const opened = M.openedAt(input.expectedUpdatedAt);
  const { docs, version } = await readForWrite(repo, input);
  if (depositFundId) findOrThrow(docs, "fund", depositFundId);
  if (!input.id) {
    const fields = M.parseExpected(input);
    const expected = stamp(
      {
        kind: "expected",
        ...fields,
        depositFundId,
        status: "expected",
        receivedTxnIds: [],
        ...UNLINKED,
      },
      now,
    );
    await repo.write({ create: [expected] }, version);
    return { expected };
  }
  const existing = findOrThrow(docs, "expected", M.id(input.id, "Expected income"));
  // The link fields aren't in `fields`, so an edit keeps them as they are.
  const fields = M.parseExpected(input, { allowZero: existing.currency === "USD" });
  checkUnchanged(existing, opened);
  if (existing.status !== "expected")
    throw new HttpError(409, "Only income that hasn't arrived yet can be edited.");
  // On a client payment, an amount she changes is hers from then on: sync
  // stops following the site's figure and one tap stops confirming it.
  const ownAmount =
    existing.linkKey && fields.amountMinor !== existing.amountMinor
      ? { amountSetByOwner: fields.amountMinor !== existing.siteAmountMinor }
      : {};
  const expected = touch(existing, { ...fields, depositFundId, ...ownAmount }, now);
  await repo.write({ replace: [expected] }, version);
  return { expected };
}

async function setExpectedStatus(repo, input, now) {
  const { docs, version } = await readForWrite(repo, input);
  const existing = findOrThrow(docs, "expected", M.id(input.id, "Expected income"));
  if (input.status !== "cancelled" && input.status !== "expected")
    throw new HttpError(400, "Status must be cancelled or expected.");
  if (existing.status === "received") throw new HttpError(409, "This has already been received.");
  // Her own choice: sync never reverses it.
  const expected = touch(existing, { status: input.status, cancelledBySite: false }, now);
  await repo.write({ replace: [expected] }, version);
  return { expected };
}

/**
 * Records expected income as received: one income transaction for the amount
 * that actually arrived and, if a fund was chosen, a deposit of it into that
 * fund (or a deposit per line of a split). All in one batch, so the money is
 * never half-recorded.
 */
async function receiveExpected(repo, input, now) {
  const { docs, version } = await readForWrite(repo, input);
  const existing = findOrThrow(docs, "expected", M.id(input.id, "Expected income"));
  if (existing.status !== "expected")
    throw new HttpError(409, "Only income that hasn't arrived yet can be received.");
  const amountMinor = M.minor(input.amountMinor, "Amount received", { positive: true });
  const receivedOn = M.date(input.date, "Date received");
  const depositFundId = input.depositFundId ? M.id(input.depositFundId, "Fund") : "";
  const splits = M.parseSplits(input.splits, amountMinor);
  if (depositFundId && splits.length)
    throw new HttpError(400, "Choose one fund or a split, not both.");
  const { funds, txns } = byKind(docs);

  // Ids derived from the expected item: a second, overlapping receive creates
  // the same ids, so its batch fails instead of recording the money twice.
  const income = stamp(
    {
      id: `rcv-${existing.id}`,
      kind: "txn",
      type: "income",
      date: receivedOn,
      amountMinor,
      fundId: "",
      toFundId: "",
      category: M.text(input.category, "Category", 40) || "Other",
      note: existing.source,
    },
    now,
  );
  // One line for the chosen fund, or one per line of a split; what isn't
  // split stays as cash.
  const lines = depositFundId ? [{ fundId: depositFundId, amountMinor }] : splits;
  const deposits = lines.map((line, i) =>
    stamp(
      {
        id: depositFundId ? `rcvd-${existing.id}` : `rcvd-${existing.id}-${i + 1}`,
        kind: "txn",
        type: "deposit",
        date: receivedOn,
        amountMinor: line.amountMinor,
        fundId: line.fundId,
        toFundId: "",
        category: "",
        note: existing.source,
      },
      now,
    ),
  );
  for (const deposit of deposits) M.checkTxnAgainstLedger(deposit, funds, txns);
  const create = [income, ...deposits];
  const updated = touch(
    existing,
    {
      status: "received",
      receivedOn,
      receivedMinor: amountMinor,
      receivedTxnIds: create.map((t) => t.id),
    },
    now,
  );
  await repo.write({ create, replace: [updated] }, version);
  return { expected: updated, txns: create };
}

/**
 * Undoes a receive, for when the amount, date or fund was wrong: removes its
 * income and deposit and puts the item back to expected, in one batch.
 */
async function unreceiveExpected(repo, input, now) {
  const { docs, version } = await readForWrite(repo, input);
  const existing = findOrThrow(docs, "expected", M.id(input.id, "Expected income"));
  if (existing.status !== "received") throw new HttpError(409, "This hasn't been received.");
  const { funds, txns } = byKind(docs);
  const ids = (existing.receivedTxnIds || []).filter((txnId) => txns.some((t) => t.id === txnId));
  M.checkDeleteTouchesNoArchivedFund(
    txns.filter((t) => ids.includes(t.id)),
    funds,
  );
  M.checkDeleteAgainstLedger(ids, txns);
  const updated = touch(
    existing,
    { status: "expected", receivedOn: "", receivedMinor: null, receivedTxnIds: [] },
    now,
  );
  await repo.write({ replace: [updated], remove: ids }, version);
  return { expected: updated };
}

/**
 * The writes that bring Expected in line with the site's client payments:
 *   - a new entry for each unpaid, uncancelled payment no entry is linked to
 *     (matched on linkKey, so one she linked by hand is never re-added);
 *   - on linked entries still expected: the site's paid date (set or
 *     cleared), the due date once a later stage falls due (only while she
 *     hasn't set one), and cancelling when the quote was cancelled.
 * Amounts and dates she set are never changed.
 */
function clientSyncWrites(docs, payments, now) {
  const expected = docs.filter((d) => d.kind === "expected");
  const byLink = new Map(expected.filter((e) => e.linkKey).map((e) => [e.linkKey, e]));
  const create = [];
  const replace = [];
  for (const p of payments) {
    const entry = byLink.get(p.linkKey);
    if (!entry) {
      if (p.paidOn || p.cancelled) continue;
      const usd = p.currency === "USD";
      create.push(
        stamp(
          {
            id: entryIdFor(p.linkKey),
            kind: "expected",
            source: p.source.slice(0, 80),
            amountMinor: usd ? 0 : p.amountMinor,
            expectedDate: p.dueOn,
            note: "",
            depositFundId: "",
            status: "expected",
            receivedTxnIds: [],
            linkKey: p.linkKey,
            link: p.link,
            currency: p.currency,
            foreignMinor: usd ? p.amountMinor : null,
            sitePaidOn: "",
            // What the site says is owed, in cedis; the amount follows it
            // until she changes the amount herself.
            siteAmountMinor: usd ? null : p.amountMinor,
          },
          now,
        ),
      );
      continue;
    }
    const changes = {};
    // Cancelled by an archive the site has since undone: expected again, and
    // brought up to date below like any other entry.
    if (entry.status === "cancelled" && entry.cancelledBySite && !p.cancelled && !p.paidOn)
      Object.assign(changes, { status: "expected", cancelledBySite: false });
    else if (entry.status !== "expected") continue;
    if ((entry.sitePaidOn || "") !== p.paidOn) changes.sitePaidOn = p.paidOn;
    if (!entry.expectedDate && p.dueOn) changes.expectedDate = p.dueOn;
    // A revised or part-paid invoice: follow what is still owed, while unpaid.
    if (!p.paidOn) {
      if (p.currency === "USD") {
        if (entry.foreignMinor !== p.amountMinor) changes.foreignMinor = p.amountMinor;
      } else if ((entry.siteAmountMinor ?? null) !== p.amountMinor) {
        changes.siteAmountMinor = p.amountMinor;
        if (!entry.amountSetByOwner) changes.amountMinor = p.amountMinor;
      }
    }
    if (p.cancelled && !p.paidOn)
      Object.assign(changes, { status: "cancelled", cancelledBySite: true });
    if (Object.keys(changes).length) replace.push(touch(entry, changes, now));
  }
  return { create, replace };
}

/**
 * Brings the quotes and invoices the site holds into Expected. It writes
 * only what it works out from the site's rows and the ledger it reads, never
 * values from the screen, so it doesn't check the screen's version. A write
 * that lands in between (another sync, or the owner saving) makes it read
 * again and work the writes out afresh.
 */
async function syncClientPayments(repo, input, now, deps) {
  let rows;
  try {
    rows = await deps.clientPayments().read();
  } catch (err) {
    throw Object.assign(
      new HttpError(503, "Couldn't check your quotes and invoices for client payments."),
      { cause: err },
    );
  }
  const payments = clientPaymentsFrom(rows, now);
  for (let attempt = 0; ; attempt++) {
    const { docs, version } = await repo.read();
    const { create, replace } = clientSyncWrites(docs, payments, now);
    if (!create.length && !replace.length) return { created: 0, updated: 0 };
    try {
      await repo.write({ create, replace }, version);
      return { created: create.length, updated: replace.length };
    } catch (err) {
      if ((err !== STALE && err !== CONFLICT) || attempt >= 2) throw err;
    }
  }
}

/**
 * Links an entry she typed by hand to the client payment sync imported for
 * the same money: hers keeps its fund, date and note and takes the link and
 * the site's amount (her own for a USD payment, which she keeps in cedis);
 * the imported entry is removed. One write.
 */
async function linkExpected(repo, input, now) {
  const { docs, version } = await readForWrite(repo, input);
  const hers = findOrThrow(docs, "expected", M.id(input.id, "Expected income"));
  const imported = findOrThrow(docs, "expected", M.id(input.importedId, "Client payment"));
  if (hers.status !== "expected" || imported.status !== "expected")
    throw new HttpError(409, "Only income that hasn't arrived yet can be linked.");
  // Only an entry sync brought in may be removed by linking; one she typed
  // and linked earlier keeps its own fund, date and note.
  if (hers.linkKey || !imported.linkKey || !imported.id.startsWith("cp-"))
    throw new HttpError(
      409,
      "Link an entry you typed to one from your quotes or invoices. Refresh and try again.",
    );
  const usd = imported.currency === "USD";
  const linked = touch(
    hers,
    {
      linkKey: imported.linkKey,
      link: imported.link,
      currency: imported.currency,
      foreignMinor: imported.foreignMinor ?? null,
      siteAmountMinor: imported.siteAmountMinor ?? null,
      sitePaidOn: imported.sitePaidOn || "",
      amountMinor: usd ? hers.amountMinor : imported.amountMinor,
      expectedDate: hers.expectedDate || imported.expectedDate,
    },
    now,
  );
  await repo.write({ replace: [linked], remove: [imported.id] }, version);
  return { expected: linked, deleted: imported.id };
}

/** Creates or replaces a fixed-id record (the profile, a month's plan). */
async function saveSingle(repo, docs, version, existing, fields, now) {
  if (existing) {
    const doc = touch(existing, fields, now);
    await repo.write({ replace: [doc] }, version);
    return doc;
  }
  const doc = stamp(fields, now);
  await repo.write({ create: [doc] }, version);
  return doc;
}

/**
 * The payday plan's settings; one record, id "profile". Funds the settings
 * create (`newFunds`) go in the same write, so setup never half happens.
 */
async function saveProfile(repo, input, now) {
  const opened = M.openedAt(input.expectedUpdatedAt);
  const newFunds = M.parseNewFunds(input.newFunds, input);
  const { docs, version } = await readForWrite(repo, input);
  const { funds, profile: existing } = byKind(docs);
  // The plan saves into the emergency fund only while there is exactly one.
  if (
    newFunds.some((n) => n.fund.group === "emergency") &&
    funds.some((f) => f.group === "emergency" && !f.archived)
  )
    throw new HttpError(409, "You already have an Emergency fund. Refresh and try again.");
  const created = newFunds.map(({ ref, fund }) => ({
    ref,
    doc: stamp({ kind: "fund", ...fund }, now),
  }));
  const refs = Object.fromEntries(created.filter((c) => c.ref).map((c) => [c.ref, c.doc.id]));
  const fields = M.parseProfile({ ...input, ...refs }, funds.concat(created.map((c) => c.doc)));
  // Spending in a bill's category is the bill's; as transport too it would count twice.
  const billOnTransport = byKind(docs).bills.find(
    (b) => !b.archived && sameCategory(b.category, fields.transportCategory),
  );
  if (billOnTransport)
    throw new HttpError(
      409,
      `${billOnTransport.name} is paid from "${billOnTransport.category}", so it can't be the transport category. Pick another one.`,
    );
  checkUnchanged(existing, opened);
  const record = { id: "profile", kind: "profile", ...fields };
  const profile = existing ? touch(existing, record, now) : stamp(record, now);
  const fundDocs = created.map((c) => c.doc);
  await repo.write(
    existing ? { create: fundDocs, replace: [profile] } : { create: [...fundDocs, profile] },
    version,
  );
  return { profile, funds: fundDocs };
}

/** A month's changes to the suggested split; saving the month again replaces them. */
async function savePlanMonth(repo, input, now) {
  const fields = M.parsePlanMonth(input);
  const { docs, version } = await readForWrite(repo, input);
  const planId = `plan-${fields.month}`;
  const existing = byKind(docs).plans.find((p) => p.id === planId) || null;
  const plan = await saveSingle(
    repo,
    docs,
    version,
    existing,
    { id: planId, kind: "plan", ...fields },
    now,
  );
  return { plan };
}

/** The same day a year later; 29 Feb becomes 28 Feb. */
function nextYear(day) {
  const [y, m, d] = day.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/**
 * Records rent paid from the rent fund in Plan settings and rolls its goal
 * over: the renewal date moves a year ahead and the target becomes next
 * year's rent. One batch, so the goal never moves without the payment.
 */
async function payRent(repo, input, now) {
  const opened = M.openedAt(input.expectedUpdatedAt);
  const amountMinor = M.minor(input.amountMinor, "Rent paid", { positive: true });
  const date = M.date(input.date, "Paid on");
  const nextTargetMinor = M.minor(input.nextTargetMinor, "Next year's rent", { positive: true });
  const { docs, version } = await readForWrite(repo, input);
  const { funds, txns, profile } = byKind(docs);
  const existing = funds.find((f) => profile && f.id === profile.rentFundId);
  if (!existing) throw new HttpError(409, "Choose your rent fund in Plan settings first.");
  checkUnchanged(existing, opened);
  if (!existing.targetDate)
    throw new HttpError(409, "Set the rent fund's renewal date first, then record the payment.");
  const txn = stamp(
    {
      kind: "txn",
      type: "fund_spend",
      date,
      amountMinor,
      fundId: existing.id,
      toFundId: "",
      category: "Rent",
      note: "",
      // What deleting this payment puts back.
      rentRollover: {
        fromDate: existing.targetDate,
        fromTargetMinor: existing.targetMinor,
        toDate: nextYear(existing.targetDate),
        toTargetMinor: nextTargetMinor,
      },
    },
    now,
  );
  M.checkTxnAgainstLedger(txn, funds, txns);
  const fund = touch(
    existing,
    { targetDate: txn.rentRollover.toDate, targetMinor: nextTargetMinor },
    now,
  );
  await repo.write({ create: [txn], replace: [fund] }, version);
  return { txn, fund };
}

/** The ids a payday's records take: the salary, then one per deposit. */
const paydayId = (month) => `payday-${month}`;
const isPaydayPart = (txnId, month) =>
  txnId === paydayId(month) || txnId.startsWith(`${paydayId(month)}-`);

/**
 * Records a payday: the salary as income and each deposit into a pot, in one
 * batch, so it is never half recorded. The ids come from the payday's month,
 * so recording the same payday twice (or two overlapping requests) is refused.
 */
/** Days either side of a payday a hand-entered salary counts as that payday (PAYDAY_GRACE_DAYS on the client). */
const PAYDAY_HAND_DAYS = 10;

async function recordPayday(repo, input, now) {
  const month = M.month(input.month, "Payday month");
  const amountMinor = M.minor(input.amountMinor, "Salary received", { positive: true });
  const date = M.date(input.date, "Arrived on");
  const lines = M.parsePaydayDeposits(input.deposits, amountMinor);
  const { docs, version } = await readForWrite(repo, input);
  const { funds, txns } = byKind(docs);
  if (txns.some((t) => isPaydayPart(t.id, month)))
    throw new HttpError(409, "This payday is already recorded. Refresh to see it.");
  // A salary entered by hand near this date is this payday already: recording
  // it again would count the income twice. Same window as Now uses.
  const byHand = txns.find(
    (t) =>
      t.type === "income" &&
      !String(t.id).startsWith("payday-") &&
      String(t.category).trim().toLowerCase() === "salary" &&
      Math.abs(Date.parse(t.date) - Date.parse(date)) <= PAYDAY_HAND_DAYS * 86_400_000,
  );
  if (byHand)
    throw new HttpError(409, `A salary is already recorded on ${byHand.date}. Refresh to see it.`);
  const income = stamp(
    {
      id: paydayId(month),
      kind: "txn",
      type: "income",
      date,
      amountMinor,
      fundId: "",
      toFundId: "",
      category: "Salary",
      note: "Payday",
    },
    now,
  );
  const deposits = lines.map((line, i) =>
    stamp(
      {
        id: `${paydayId(month)}-${i + 1}`,
        kind: "txn",
        type: "deposit",
        date,
        amountMinor: line.amountMinor,
        fundId: line.fundId,
        toFundId: "",
        category: "",
        note: "Payday",
      },
      now,
    ),
  );
  for (const deposit of deposits) M.checkTxnAgainstLedger(deposit, funds, txns);
  const create = [income, ...deposits];
  await repo.write({ create }, version);
  return { txns: create };
}

/**
 * Splits cash on hand into pots: one deposit per pot, written in one batch so
 * a split is never half done. Refused when the pots add up to more than the
 * cash on hand.
 */
async function splitCash(repo, input, now) {
  const date = M.date(input.date, "Date");
  const { docs, version } = await readForWrite(repo, input);
  const { funds, txns } = byKind(docs);
  const lines = M.parsePaydayDeposits(
    input.deposits,
    Math.max(0, M.cashBalance(txns)),
    "The pots add up to more than your cash on hand.",
  );
  if (!lines.length) throw new HttpError(400, "Put an amount into at least one pot.");
  const deposits = lines.map((line) =>
    stamp(
      {
        kind: "txn",
        type: "deposit",
        date,
        amountMinor: line.amountMinor,
        fundId: line.fundId,
        toFundId: "",
        category: "",
        note: "Split cash",
      },
      now,
    ),
  );
  for (const deposit of deposits) M.checkTxnAgainstLedger(deposit, funds, txns);
  await repo.write({ create: deposits }, version);
  return { txns: deposits };
}

/**
 * Undoes a recorded payday, salary and deposits together, with the checks a
 * delete has: no fund left below zero, no archived fund changed.
 */
async function undoPayday(repo, input) {
  const month = M.month(input.month, "Payday month");
  const { docs, version } = await readForWrite(repo, input);
  const { funds, txns } = byKind(docs);
  const parts = txns.filter((t) => isPaydayPart(t.id, month));
  if (!parts.length) throw new HttpError(404, "That payday isn't recorded. Refresh and try again.");
  M.checkDeleteTouchesNoArchivedFund(parts, funds);
  M.checkDeleteAgainstLedger(
    parts.map((t) => t.id),
    txns,
  );
  const ids = parts.map((t) => t.id);
  await repo.write({ remove: ids }, version);
  return { deleted: ids };
}

/** Writes this month's next payday brief by hand (shared/finance/briefRun.js). */
async function writeBrief(repo, _input, now, deps) {
  const { docs } = await repo.read();
  return writeBriefFor(
    { repo, config: deps.briefConfig(), fetch: deps.fetch, log: deps.log },
    { docs, now, by: "owner" },
  );
}

/** Adds one of her own institutions to the brief's list, or changes one. */
async function saveInstitution(repo, input, now) {
  const fields = I.parseInstitution(input);
  const { docs, version } = await readForWrite(repo, input);
  if (!input.id) {
    const institution = stamp({ kind: "institution", ...fields }, now);
    await repo.write({ create: [institution] }, version);
    return { institution };
  }
  const existing = findOrThrow(docs, "institution", M.id(input.id, "Institution"));
  const institution = touch(existing, fields, now);
  await repo.write({ replace: [institution] }, version);
  return { institution };
}

/** Takes an institution off the brief's list: hers are deleted, seed entries hidden. */
async function deleteInstitution(repo, input, now) {
  const instId = M.id(input.id, "Institution");
  const { docs, version } = await readForWrite(repo, input);
  if (docs.some((d) => d.kind === "institution" && d.id === instId)) {
    await repo.write({ remove: [instId] }, version);
    return { deleted: instId };
  }
  const removedId = `${I.REMOVED_PREFIX}${instId}`;
  if (!I.SEED.some((s) => s.id === instId) || docs.some((d) => d.id === removedId))
    throw new HttpError(404, "That institution is no longer on the list. Refresh and try again.");
  const marker = stamp({ id: removedId, kind: "institution-removed", seedId: instId }, now);
  await repo.write({ create: [marker] }, version);
  return { deleted: instId };
}

const MY_BANKS_ID = "my-banks";
const MAX_MY_BANKS = 5;

/** Her banks still on the brief's list, in her order. Never sent to the AI. */
function myBanksIn(docs) {
  const stored = docs.find((d) => d.id === MY_BANKS_ID);
  if (!stored) return [];
  const listed = new Set(I.allowList(docs).map((i) => i.id));
  return stored.bankIds.filter((id) => listed.has(id));
}

/** The banks she uses, in her order: Bank of Ghana banks on the list, up to five. */
async function saveMyBanks(repo, input, now) {
  const { bankIds } = input;
  if (!Array.isArray(bankIds) || !bankIds.every((id) => typeof id === "string"))
    throw new HttpError(400, "Choose banks from the list.");
  if (bankIds.length > MAX_MY_BANKS) throw new HttpError(400, "Choose up to 5 banks.");
  if (new Set(bankIds).size !== bankIds.length) throw new HttpError(400, "Choose each bank once.");
  const { docs, version } = await readForWrite(repo, input);
  const banks = new Set(
    I.allowList(docs)
      .filter(I.isBank)
      .map((i) => i.id),
  );
  if (!bankIds.every((id) => banks.has(id)))
    throw new HttpError(400, "Choose banks from the list.");
  const existing = docs.find((d) => d.id === MY_BANKS_ID) ?? null;
  const fields = { id: MY_BANKS_ID, kind: "my-banks", bankIds };
  await saveSingle(repo, docs, version, existing, fields, now);
  return { myBanks: bankIds };
}

module.exports = {
  list,
  saveMyBanks,
  writeBrief,
  saveInstitution,
  deleteInstitution,
  payRent,
  recordPayday,
  splitCash,
  undoPayday,
  saveProfile,
  savePlanMonth,
  saveFund,
  deleteFund,
  saveBill,
  deleteBill,
  addTxn,
  deleteTxn,
  saveBudget,
  deleteBudget,
  saveMoneyPlan,
  deleteMoneyPlan,
  saveExpected,
  setExpectedStatus,
  receiveExpected,
  unreceiveExpected,
  syncClientPayments,
  linkExpected,
};
