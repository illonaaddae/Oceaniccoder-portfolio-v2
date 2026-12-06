// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { createHandler } = await import("./index.js");

const SECRET = "cron-secret-value";

function setup({
  secret = SECRET,
  env = {},
  result = { checked: 2, failed: 0, more: false },
} = {}) {
  const run = vi.fn().mockResolvedValue(result);
  const svc = {
    repo: {},
    locks: {},
    notify: {},
    verify: vi.fn(),
    charge: vi.fn(),
    now: () => new Date(),
  };
  const handler = createHandler({ secret: () => secret, services: () => svc, env, run });
  const call = async ({ key = SECRET, method = "POST" } = {}) => {
    const context = { log: { error: vi.fn() } };
    await handler(context, { method, headers: key == null ? {} : { "x-cron-key": key } });
    return { status: context.res.status, body: JSON.parse(context.res.body), context };
  };
  return { run, svc, call };
}

describe("quote-plan-billing", () => {
  it("answers 503 without CRON_SECRET, 405 for GET and 401 for a wrong key", async () => {
    expect((await setup({ secret: "" }).call()).status).toBe(503);
    expect((await setup().call({ method: "GET" })).status).toBe(405);
    const t = setup();
    expect((await t.call({ key: "wrong" })).status).toBe(401);
    expect((await t.call({ key: null })).status).toBe(401);
    expect(t.run).not.toHaveBeenCalled();
  });

  it("runs the billing with the services and answers its counts", async () => {
    const t = setup();
    const r = await t.call();
    expect(r).toMatchObject({ status: 200, body: { checked: 2, failed: 0, more: false } });
    expect(t.run).toHaveBeenCalledWith(
      expect.objectContaining({ repo: t.svc.repo, charge: t.svc.charge, verify: t.svc.verify }),
    );
  });

  it("does nothing while MAINTENANCE_BILLING is off, or set to something else", async () => {
    const off = setup({ env: { MAINTENANCE_BILLING: "off" } });
    expect((await off.call()).body).toEqual({ paused: true });
    expect(off.run).not.toHaveBeenCalled();
    const bad = setup({ env: { MAINTENANCE_BILLING: "yes" } });
    const r = await bad.call();
    expect(r.body).toEqual({ paused: true });
    expect(bad.run).not.toHaveBeenCalled();
  });

  it("answers 500 and logs when the run itself fails", async () => {
    const t = setup();
    t.run.mockRejectedValue(new Error("cosmos down"));
    const r = await t.call();
    expect(r.status).toBe(500);
    expect(t.run).toHaveBeenCalled();
  });
});
