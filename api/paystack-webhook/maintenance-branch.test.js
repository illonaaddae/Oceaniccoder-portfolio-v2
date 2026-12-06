// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "crypto";
import { createRequire } from "module";

// Load through Node's require so the spy and index.js share one module object
// (vi.mock does not intercept CommonJS require; see create-booking.test.js).
const require = createRequire(import.meta.url);
const quoteService = require("../shared/quotes/service.js");
const handler = require("./index.js");

const SECRET = "sk_test_webhook";

function signed(event) {
  const rawBody = JSON.stringify(event);
  const signature = crypto.createHmac("sha512", SECRET).update(rawBody).digest("hex");
  return { method: "POST", rawBody, body: event, headers: { "x-paystack-signature": signature } };
}

describe("paystack-webhook maintenance branch", () => {
  const event = {
    event: "charge.success",
    data: {
      reference: "Q-2026-0007-M1-1-ABCDEFGH",
      domain: "test",
      amount: 40000,
      currency: "GHS",
      metadata: { kind: "maintenance" },
    },
  };
  let spy;
  beforeEach(() => {
    process.env.PAYSTACK_SECRET_KEY = SECRET;
    delete process.env.RESEND_API_KEY;
    spy = vi.spyOn(quoteService, "handleMaintenanceCharge");
  });
  afterEach(() => {
    spy.mockRestore();
    delete process.env.PAYSTACK_SECRET_KEY;
  });
  const run = async (req) => {
    const context = {
      res: null,
      log: Object.assign(vi.fn(), { info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
    };
    await handler(context, req);
    return context.res;
  };

  it("settles maintenance charges through the quote service", async () => {
    spy.mockResolvedValue({ state: "success" });
    expect((await run(signed(event))).status).toBe(200);
    expect(spy).toHaveBeenCalledWith("Q-2026-0007-M1-1-ABCDEFGH");
  });

  it("answers 500 so Paystack retries when settling throws", async () => {
    spy.mockRejectedValue(new Error("Cosmos down"));
    expect((await run(signed(event))).status).toBe(500);
  });

  it("acknowledges an unknown reference with 200", async () => {
    spy.mockResolvedValue({ state: "unknown" });
    expect((await run(signed(event))).status).toBe(200);
  });
});
