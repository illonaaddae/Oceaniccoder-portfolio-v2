import { PAYMENT_CONFIG } from "@/config/payment";
import { loadPaystackV1 } from "@/utils/paystackV1";
import type { MomoNetwork } from "./MomoNetworkPicker";

/** Safe public invoice fields returned by /api/get-invoice. */
export interface PublicInvoice {
  invoiceNumber: string;
  clientName: string;
  clientEmail: string;
  /** Major units, e.g. 500 for GHS 500.00. */
  total: number;
  currency: string;
  status: string;
  dueDate: string | null;
  estimatedDelivery: string | null;
  /** Set when get-invoice let the admin session in instead of an unlock. */
  preview?: boolean;
}

export type InvoiceChannel = "card" | "momo";

/**
 * Opens Paystack's inline window for a card or Mobile Money payment of an
 * invoice. Resolves "paid" when Paystack's callback fires and "closed" when
 * the client shuts the window; rejects when the script won't load.
 *
 * The client UI only flips to its paid view: /api/paystack-webhook owns the
 * invoice's "paid" status and the payments row.
 */
export async function openInvoicePaystack(
  invoice: Pick<
    PublicInvoice,
    "invoiceNumber" | "clientEmail" | "total" | "currency" | "clientName"
  >,
  channel: InvoiceChannel,
  network: MomoNetwork | null,
): Promise<"paid" | "closed"> {
  const PaystackPop = await loadPaystackV1();
  return new Promise((resolve) => {
    const handler = PaystackPop.setup({
      key: PAYMENT_CONFIG.paystackPublicKey,
      email: invoice.clientEmail,
      amount: Math.round(invoice.total * 100),
      currency: invoice.currency,
      ref: `OC-${invoice.invoiceNumber}-${Date.now()}`,
      channels: [channel === "momo" ? "mobile_money" : "card"],
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        custom_fields: [
          {
            display_name: "Invoice",
            variable_name: "invoiceNumber",
            value: invoice.invoiceNumber,
          },
          { display_name: "Client", variable_name: "clientName", value: invoice.clientName },
          ...(channel === "momo" && network
            ? [{ display_name: "Network", variable_name: "momoNetwork", value: network }]
            : []),
        ],
      },
      callback: () => resolve("paid"),
      onClose: () => resolve("closed"),
    });
    handler.openIframe();
  });
}
