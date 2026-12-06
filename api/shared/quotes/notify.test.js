// @vitest-environment node
import { createRequire } from "module";
import { describe, it, expect, vi } from "vitest";

const M = await import("./model.js");
const { createNotifier } = await import("./notify.js");

const quote = (status) => ({
  id: "q1",
  quoteNumber: "Q-2026-0001",
  status,
  revision: 1,
  clientName: "Prince Ofori",
  clientEmail: "kofi@example.com",
  currency: "GHS",
  title: "Tour site",
  items: [{ id: "item-1", description: "Website", qty: 1, unitMinor: 100000 }],
  discountMinor: 0,
  subtotalMinor: 100000,
  totalMinor: 100000,
  schedule: M.DEFAULT_SCHEDULE,
  validDays: 14,
  sentAt: "2026-10-10T09:00:00.000Z",
  validUntil: "2026-10-24T09:00:00.000Z",
  payState: { due: {} },
});

describe("notify.quoteEmailAgain", () => {
  it("sends the quote email to the given address, not the client's", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: "https://oceaniccoder.dev" });
    const r = await n.quoteEmailAgain(quote("sent"), "tok", [], "prince_ofori@hotmail.com");
    expect(r.ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0][0];
    expect(mail.to).toBe("prince_ofori@hotmail.com");
    expect(mail.subject).toMatch(/quote from OceanicCoder: Tour site/i);
    expect(mail.html).toContain("https://oceaniccoder.dev/q/tok");
  });

  it("uses the accepted-quote email once the client has accepted", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: "https://oceaniccoder.dev" });
    const q = quote("accepted");
    const stages = M.stageStates(q, [], Date.parse("2026-10-11T09:00:00.000Z"));
    await n.quoteEmailAgain(q, "tok", stages, "prince_ofori@hotmail.com");
    const expected = vi.fn().mockResolvedValue({ ok: true });
    await createNotifier({ send: expected, base: "https://oceaniccoder.dev" }).quoteAccepted(
      { ...q, clientEmail: "prince_ofori@hotmail.com" },
      "tok",
      stages,
    );
    expect(send.mock.calls[0][0].subject).toBe(expected.mock.calls[0][0].subject);
  });

  it("sends the stage invoice, not the deposit email, once the deposit is paid", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const q = {
      ...quote("accepted"),
      respondedAt: "2026-10-11T09:00:00.000Z",
      payState: { due: { balance: "2026-11-01T09:00:00.000Z" } },
    };
    const paid = [{ stageId: "deposit", status: "success", paidAt: "2026-10-12T09:00:00.000Z" }];
    const stages = M.stageStates(q, paid, Date.parse("2026-11-02T09:00:00.000Z"));
    await createNotifier({ send, base: "https://oceaniccoder.dev" }).quoteEmailAgain(
      q,
      "tok",
      stages,
      "prince_ofori@hotmail.com",
    );
    const mail = send.mock.calls[0][0];
    expect(mail.subject).toMatch(/^Invoice Q-2026-0001-INV-2: Balance/);
    expect(mail.text).not.toMatch(/pay the deposit/i);
  });

  it("sends nothing for an accepted quote with nothing due", async () => {
    const send = vi.fn();
    const q = { ...quote("accepted"), respondedAt: "2026-10-11T09:00:00.000Z" };
    const paid = [{ stageId: "deposit", status: "success", paidAt: "2026-10-12T09:00:00.000Z" }];
    const stages = M.stageStates(q, paid, Date.parse("2026-11-02T09:00:00.000Z"));
    const r = await createNotifier({ send }).quoteEmailAgain(q, "tok", stages, "a@b.co");
    expect(r.ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("returns a failure instead of throwing when sending fails", async () => {
    const send = vi.fn().mockRejectedValue(new Error("network down"));
    const r = await createNotifier({ send }).quoteEmailAgain(quote("sent"), "tok", [], "a@b.co");
    expect(r).toEqual({ ok: false, error: "network down" });
  });
});

describe("one-time link codes", () => {
  const BASE = "https://oceaniccoder.dev";
  const links = (text) => text.match(/https:\/\/oceaniccoder\.dev\/q\/\S+/g) || [];

  it("puts the code on the quote link, in the html and the text", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    await createNotifier({ send, base: BASE }).quoteSent(quote("sent"), "tok", "CODE1");
    const mail = send.mock.calls[0][0];
    expect(mail.html).toContain(`${BASE}/q/tok#k=CODE1`);
    expect(links(mail.text)).toEqual([`${BASE}/q/tok#k=CODE1`]);
  });

  it("puts the code on the pay and invoice links of a payment request", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const q = {
      ...quote("accepted"),
      respondedAt: "2026-10-11T09:00:00.000Z",
      payState: { due: { balance: "2026-11-01T09:00:00.000Z" } },
    };
    const stages = M.stageStates(q, [], Date.parse("2026-11-02T09:00:00.000Z"));
    await createNotifier({ send, base: BASE }).paymentRequest(q, stages[1], "tok", stages, "C2");
    const { html, text } = send.mock.calls[0][0];
    expect(html).toContain(`${BASE}/q/tok/pay/balance#k=C2`);
    expect(html).toContain(`${BASE}/q/tok/invoice/balance#k=C2`);
    expect(links(text).length).toBeGreaterThan(0);
    expect(links(text).every((l) => l.endsWith("#k=C2"))).toBe(true);
  });

  it("puts the code on every link of an accepted quote emailed again", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const q = quote("accepted");
    const stages = M.stageStates(q, [], Date.parse("2026-10-11T09:00:00.000Z"));
    await createNotifier({ send, base: BASE }).quoteEmailAgain(q, "tok", stages, "a@b.co", "C3");
    const { text } = send.mock.calls[0][0];
    expect(links(text).length).toBeGreaterThan(0);
    expect(links(text).every((l) => l.endsWith("#k=C3"))).toBe(true);
  });

  it("leaves the links bare without a code", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    await createNotifier({ send, base: BASE }).quoteEmailAgain(quote("sent"), "tok", [], "a@b.co");
    expect(send.mock.calls[0][0].text).not.toContain("#k=");
  });

  it("tells the client's own copy it opens straight away", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: BASE });
    await n.quoteEmailAgain(quote("sent"), "tok", [], "kofi@example.com", "C4");
    expect(send.mock.calls[0][0].text).toContain("This link usually opens straight away.");
  });

  it("tells an extra address the link asks for a code sent to the client", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: BASE });
    await n.quoteEmailAgain(quote("sent"), "tok", [], "a@b.co", null, true);
    const { html, text } = send.mock.calls[0][0];
    for (const body of [html, text]) {
      expect(body).toContain("This link asks for a short code that we email to Prince.");
      expect(body).not.toContain("usually opens straight away");
      expect(body).not.toContain("kofi@example.com");
    }
  });
});

describe("notify.paymentReceived receipt link code", () => {
  const BASE = "https://oceaniccoder.dev";
  const require = createRequire(import.meta.url);
  const { receiptCodeMinter, createNotifier: notifier } = require("./notify.js");
  const { receiptAccess } = require("../receipts/access.js");
  const { createFakeLocks } = require("./fakes.js");
  const NOW = Date.parse("2026-10-12T09:00:00.000Z");
  const ENV = { QUOTE_ACCESS_SECRET: "s".repeat(40), RECEIPT_SIGNING_SECRET: "r".repeat(40) };
  const q = { ...quote("accepted"), respondedAt: "2026-10-11T09:00:00.000Z" };
  const p = {
    stageId: "deposit",
    paystackReference: "R-100",
    amountMinor: 50000,
    currency: "GHS",
    method: "card",
    paidAt: "2026-10-12T09:00:00.000Z",
    clientEmail: "payer@example.com",
  };
  const stages = M.stageStates(q, [{ ...p, status: "success", kind: "quote" }], NOW);
  const receiptCode = (text) => /\/receipt\/R-100\?s=[^#\s]+#k=(\S+)/.exec(text)?.[1];

  it("puts a receipt link code the receipt gate accepts on the payer's email", async () => {
    const locks = createFakeLocks({ now: () => NOW });
    const send = vi.fn().mockResolvedValue({ ok: true });
    const mintReceiptCode = receiptCodeMinter({ locks, env: ENV, nowMs: () => NOW });
    const n = notifier({
      send,
      base: BASE,
      receiptSecret: ENV.RECEIPT_SIGNING_SECRET,
      adminEmail: "admin@example.com",
      mintReceiptCode,
    });
    expect((await n.paymentReceived(q, p, stages)).ok).toBe(true);
    const mail = send.mock.calls.find(([m]) => m.to === "payer@example.com")[0];
    const code = receiptCode(mail.text);
    expect(code).toBeTruthy();
    expect(mail.html).toContain(`#k=${code}`);
    const check = await receiptAccess.checkLinkCode({
      secret: ENV.QUOTE_ACCESS_SECRET,
      locks,
      record: { quote: q, payment: p },
      linkCode: code,
      nowMs: NOW,
    });
    expect(check.ok).toBe(true);
  });

  it.each([
    ["the gate is off", { ...ENV, RECEIPT_ACCESS_GATE: "off" }, "gate off"],
    ["the access secret is missing", { RECEIPT_SIGNING_SECRET: ENV.RECEIPT_SIGNING_SECRET }, ""],
  ])("sends a bare receipt link and logs when %s", async (_, env, reason) => {
    const log = vi.fn();
    const send = vi.fn().mockResolvedValue({ ok: true });
    const mintReceiptCode = receiptCodeMinter({ locks: createFakeLocks(), env, log });
    const r = await notifier({
      send,
      base: BASE,
      receiptSecret: ENV.RECEIPT_SIGNING_SECRET,
      adminEmail: "admin@example.com",
      mintReceiptCode,
    }).paymentReceived(q, p, stages);
    expect(r.ok).toBe(true);
    const mail = send.mock.calls.find(([m]) => m.to === "payer@example.com")[0];
    expect(mail.text).toMatch(/\/receipt\/R-100\?s=/);
    expect(mail.text).not.toContain("#k=");
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(
        `notify receipt link code skipped quote=Q-2026-0001 reason=${reason}`,
      ),
    );
  });

  it("still sends the receipt when reading the epoch fails", async () => {
    const log = vi.fn();
    const send = vi.fn().mockResolvedValue({ ok: true });
    const locks = { has: vi.fn().mockRejectedValue(new Error("cosmos down")) };
    const mintReceiptCode = receiptCodeMinter({ locks, env: ENV, log });
    const r = await notifier({
      send,
      base: BASE,
      receiptSecret: ENV.RECEIPT_SIGNING_SECRET,
      adminEmail: "admin@example.com",
      mintReceiptCode,
    }).paymentReceived(q, p, stages);
    expect(r.ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0].text).not.toContain("#k=");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("reason=cosmos down"));
  });
});

describe("notify plan emails", () => {
  const plan = {
    id: "mp-1",
    name: "Care",
    period: "month",
    amountMinor: 40000,
    currency: "GHS",
    method: "card",
    status: "active",
    startsOn: "2027-01-12",
    paidThrough: "2027-02-12",
    clientEmail: "plan@example.com",
    card: { brand: "visa", last4: "4081" },
    cardAuth: { code: "AUTH_secret" },
  };
  const payment = { paystackReference: "REF-1", paidAt: "2027-01-12T10:00:00.000Z" };
  const make = (send) =>
    createNotifier({
      send,
      base: "https://oceaniccoder.dev",
      adminEmail: "owner@example.com",
      receiptSecret: "s",
    });

  it("sends the client a receipt and the owner an alert when a plan is paid", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const r = await make(send).planPaid(quote("accepted"), plan, payment);
    expect(r.ok).toBe(true);
    expect(send.mock.calls.map((c) => c[0].to).sort()).toEqual([
      "owner@example.com",
      "plan@example.com",
    ]);
    const client = send.mock.calls.find((c) => c[0].to === "plan@example.com")[0];
    expect(client.html).toContain("https://oceaniccoder.dev/plan/q1?s=");
    for (const [mail] of send.mock.calls) {
      expect(mail.html + mail.text).not.toContain("AUTH_secret");
    }
  });

  it("sends the scheduled and cancelled emails to the plan's email, and the new-plan alert to the owner", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = make(send);
    await n.planScheduled(quote("accepted"), { ...plan, status: "scheduled", paidThrough: null });
    await n.planCancelled(quote("accepted"), plan);
    await n.planNew(quote("accepted"), plan);
    expect(send.mock.calls.map((c) => c[0].to)).toEqual([
      "plan@example.com",
      "plan@example.com",
      "owner@example.com",
    ]);
  });

  it("returns a failure instead of throwing when a plan email fails", async () => {
    const send = vi.fn().mockRejectedValue(new Error("Resend down"));
    const r = await make(send).planPaid(quote("accepted"), plan, payment);
    expect(r).toEqual({ ok: false, error: "Resend down" });
  });

  it("sends the billing run's emails with a pay link, and alerts the owner when a payment is missed or a plan stops", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = make(send);
    const overdue = {
      ...plan,
      status: "overdue",
      dunning: { period: 2, since: "2027-02-13", reminders: 0 },
    };
    await n.planFirstPay(quote("accepted"), { ...plan, periodsPaid: 0, paidThrough: null });
    await n.planInvoice(quote("accepted"), plan);
    await n.planReminder(quote("accepted"), overdue);
    expect(send.mock.calls.map((c) => c[0].to)).toEqual([
      "plan@example.com",
      "plan@example.com",
      "plan@example.com",
    ]);
    send.mockClear();
    const missed = await n.planMissed(quote("accepted"), overdue, { reason: "expired" });
    expect(missed.ok).toBe(true);
    await n.planStopped(quote("accepted"), { ...overdue, status: "stopped" });
    expect(send.mock.calls.map((c) => c[0].to).sort()).toEqual([
      "owner@example.com",
      "owner@example.com",
      "plan@example.com",
      "plan@example.com",
    ]);
    const client = send.mock.calls.find((c) => c[0].to === "plan@example.com")[0];
    expect(client.text).toContain("has expired");
    expect(client.html).toContain("https://oceaniccoder.dev/plan/q1?s=");
    expect(client.text).toContain("20 Feb 2027");
    for (const [mail] of send.mock.calls)
      expect(mail.html + mail.text).not.toContain("AUTH_secret");
  });

  it("leaves the plan link out without a signing secret", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: "https://oceaniccoder.dev", receiptSecret: "" });
    await n.planScheduled(quote("accepted"), { ...plan, status: "scheduled" });
    expect(send.mock.calls[0][0].html).not.toContain("/plan/");
  });
});

describe("notify.maintenanceOffer", () => {
  it("links the offer email to the plan page", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const n = createNotifier({ send, base: "https://oceaniccoder.dev", receiptSecret: "s" });
    const q = {
      ...quote("accepted"),
      extras: {
        maintenance: {
          freeDays: 30,
          plans: [
            { id: "care", name: "Care", monthlyMinor: 40000, yearlyMinor: null, includes: "" },
          ],
        },
      },
    };
    await n.maintenanceOffer(q, []);
    const mail = send.mock.calls[0][0];
    expect(mail.html).toMatch(/href="https:\/\/oceaniccoder\.dev\/plan\/q1\?s=[A-Za-z0-9_-]{32}"/);
    expect(mail.text).toContain("Choose a plan: https://oceaniccoder.dev/plan/q1?s=");
  });
});
