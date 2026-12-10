// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { createFakeFinanceRepo } from "../shared/finance/repo.js";

const { createHandler } = await import("./index.js");

const SECRET = "cron-secret-value";
const ON = { off: false, to: "owner@example.com" };
const base = {
  scope: "me",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};
const bill = (name, fields = {}) => ({
  ...base,
  id: name.toLowerCase(),
  kind: "bill",
  name,
  type: "fixed",
  amountMinor: 25000,
  dueDay: 12,
  category: name,
  archived: false,
  ...fields,
});
const paid = (category, date, amountMinor) => ({
  ...base,
  id: `t-${category}-${date}`,
  kind: "txn",
  type: "expense",
  date,
  amountMinor,
  fundId: "",
  toFundId: "",
  category,
  note: "",
});

function setup({ docs = [], config = ON, at = "2026-12-09T08:00:00.000Z", sendResult } = {}) {
  const repo = createFakeFinanceRepo(docs);
  const send = vi.fn(async () => sendResult ?? { ok: true, id: "email-1" });
  let now = new Date(at);
  const handler = createHandler({
    repo: () => repo,
    config: () => config,
    send,
    now: () => now,
    secret: () => SECRET,
  });
  const call = async ({ key = SECRET, method = "POST" } = {}) => {
    const context = { log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } };
    await handler(context, { method, headers: key == null ? {} : { "x-cron-key": key } });
    return { status: context.res.status, body: JSON.parse(context.res.body) };
  };
  const markers = async () =>
    (await repo.read()).docs
      .filter((d) => d.kind === "bill-reminder")
      .map((d) => d.id)
      .sort();
  return { call, send, markers, setNow: (iso) => (now = new Date(iso)) };
}

describe("/api/bill-reminders-due", () => {
  it("is reachable by the daily job, not caught by the admin-only finance route", async () => {
    const { readFile } = await import("node:fs/promises");
    const config = JSON.parse(
      await readFile(new URL("../../public/staticwebapp.config.json", import.meta.url), "utf8"),
    );
    const path = "/api/bill-reminders-due";
    const caught = config.routes.some(
      (r) =>
        r.allowedRoles &&
        (r.route.endsWith("*") ? path.startsWith(r.route.slice(0, -1)) : r.route === path),
    );
    expect(caught).toBe(false);
  });

  it("refuses without the cron key, and off POST", async () => {
    const { call, send } = setup({ docs: [bill("Internet", { dueDay: 9 })] });
    expect((await call({ key: null })).status).toBe(401);
    expect((await call({ key: "wrong" })).status).toBe(401);
    expect((await call({ method: "GET" })).status).toBe(405);
    expect(send).not.toHaveBeenCalled();
  });

  it("emails one reminder listing bills due soon and overdue", async () => {
    // Today is 9 Dec: Internet is due on the 12th, Water was due on the 5th.
    const { call, send, markers } = setup({
      docs: [bill("Internet"), bill("Water", { dueDay: 5, amountMinor: 8000 })],
    });
    const res = await call();
    expect(res).toEqual({ status: 200, body: { sent: 2 } });
    expect(send).toHaveBeenCalledTimes(1);
    const email = send.mock.calls[0][0];
    expect(email.to).toBe("owner@example.com");
    expect(email.subject).toBe("Bills: Water overdue, Internet due in 3 days");
    expect(email.text).toMatch(/Water.*GHS 80\.00.*overdue since 5 Dec/);
    expect(email.text).toMatch(/Internet.*GHS 250\.00.*due in 3 days \(12 Dec\)/);
    expect(email.html).toContain("Internet");
    expect(await markers()).toEqual([
      "bill-reminder-internet-2026-12-soon",
      "bill-reminder-water-2026-12-overdue",
    ]);
  });

  it("sends each reminder once a month: once soon, once overdue", async () => {
    const { call, send, setNow } = setup({ docs: [bill("Internet")] });
    expect((await call()).body).toEqual({ sent: 1 });
    // Still due soon tomorrow, and a second run the same day: nothing new.
    expect((await call()).body).toEqual({ skipped: "none" });
    setNow("2026-12-10T08:00:00.000Z");
    expect((await call()).body).toEqual({ skipped: "none" });
    // Past its day unpaid: one more, saying it's overdue.
    setNow("2026-12-13T08:00:00.000Z");
    expect((await call()).body).toEqual({ sent: 1 });
    expect(send.mock.calls[1][0].subject).toBe("Bills: Internet overdue");
    setNow("2026-12-20T08:00:00.000Z");
    expect((await call()).body).toEqual({ skipped: "none" });
    // A new month starts again.
    setNow("2027-01-10T08:00:00.000Z");
    expect((await call()).body).toEqual({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("leaves out bills that are paid, prepaid, archived, or not due for a while", async () => {
    const { call, send } = setup({
      docs: [
        bill("Internet"),
        paid("Internet", "2026-12-02", 25000),
        bill("ECG", { type: "prepaid", dueDay: 0 }),
        bill("Gym", { dueDay: 5, archived: true }),
        bill("Water", { dueDay: 20 }),
      ],
    });
    expect((await call()).body).toEqual({ skipped: "none" });
    expect(send).not.toHaveBeenCalled();
  });

  it("does nothing when switched off or with no one to send to", async () => {
    const docs = [bill("Internet")];
    const off = setup({ docs, config: { off: true, to: "owner@example.com" } });
    expect((await off.call()).body).toEqual({ skipped: "off" });
    const nobody = setup({ docs, config: { off: false, to: "" } });
    expect((await nobody.call()).body).toEqual({ skipped: "no recipient" });
    expect(off.send).not.toHaveBeenCalled();
    expect(nobody.send).not.toHaveBeenCalled();
    expect(await off.markers()).toEqual([]);
  });

  it("fails loudly when the email doesn't send, and doesn't send it twice", async () => {
    const { call, send, markers } = setup({
      docs: [bill("Internet")],
      sendResult: { ok: false, error: "Resend 500" },
    });
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/reminder email didn't send/);
    expect(await markers()).toEqual(["bill-reminder-internet-2026-12-soon"]);
    expect((await call()).body).toEqual({ skipped: "none" });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
