import { beforeEach, describe, expect, it, vi } from "vitest";

const setup = vi.fn();
const openIframe = vi.fn();
vi.mock("@/utils/paystackV1", () => ({
  loadPaystackV1: vi.fn(async () => ({ setup })),
}));

import { loadPaystackV1 } from "@/utils/paystackV1";
import { openInvoicePaystack } from "./invoicePay";

const invoice = {
  invoiceNumber: "INV-2026-0042",
  clientEmail: "ama@example.com",
  total: 1500.5,
  currency: "GHS",
  clientName: "Ama Owusu",
};

type Config = {
  amount: number;
  email: string;
  currency: string;
  ref: string;
  channels: string[];
  metadata: { invoiceNumber: string; custom_fields: { variable_name: string; value: string }[] };
  callback: () => void;
  onClose: () => void;
};
const lastConfig = () => setup.mock.calls[setup.mock.calls.length - 1]?.[0] as Config;

beforeEach(() => {
  setup.mockReset().mockReturnValue({ openIframe });
  openIframe.mockReset();
});

describe("openInvoicePaystack", () => {
  it("opens a card payment for the invoice's amount in minor units", async () => {
    const done = openInvoicePaystack(invoice, "card", null);
    await vi.waitFor(() => expect(openIframe).toHaveBeenCalled());
    const config = lastConfig();
    expect(config.amount).toBe(150050);
    expect(config.email).toBe("ama@example.com");
    expect(config.currency).toBe("GHS");
    expect(config.channels).toEqual(["card"]);
    expect(config.ref).toMatch(/^OC-INV-2026-0042-\d+$/);
    expect(config.metadata.invoiceNumber).toBe("INV-2026-0042");
    expect(config.metadata.custom_fields.map((f) => f.variable_name)).toEqual([
      "invoiceNumber",
      "clientName",
    ]);
    config.callback();
    await expect(done).resolves.toBe("paid");
  });

  it("sends Mobile Money with the chosen network", async () => {
    const done = openInvoicePaystack(invoice, "momo", "mtn");
    await vi.waitFor(() => expect(openIframe).toHaveBeenCalled());
    const config = lastConfig();
    expect(config.channels).toEqual(["mobile_money"]);
    expect(config.metadata.custom_fields[config.metadata.custom_fields.length - 1]).toMatchObject({
      variable_name: "momoNetwork",
      value: "mtn",
    });
    config.onClose();
    await expect(done).resolves.toBe("closed");
  });

  it("fails when Paystack won't load", async () => {
    vi.mocked(loadPaystackV1).mockRejectedValueOnce(new Error("Failed to load Paystack"));
    await expect(openInvoicePaystack(invoice, "card", null)).rejects.toThrow();
    expect(setup).not.toHaveBeenCalled();
  });
});
