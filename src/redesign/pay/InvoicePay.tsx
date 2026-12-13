import { useCallback, useEffect, useId, useRef, useState, type ComponentRef } from "react";
import { FaApple } from "react-icons/fa6";
import {
  LuArrowRight,
  LuCheck,
  LuCreditCard,
  LuInfo,
  LuLandmark,
  LuLock,
  LuMail,
  LuSmartphone,
} from "react-icons/lu";
import { MOMO_NETWORKS, type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";
import ApplePayPayment from "@/components/Payment/ApplePayPayment";
import type { InvoiceChannel, PublicInvoice } from "@/components/Payment/invoicePay";
import { PAYMENT_CONFIG } from "@/config/payment";
import { formatDate, formatMinor } from "@/utils/quoteMath";
import { BillCard, CopyRow, NET_BRAND, type BillMethod } from "./payParts";
import { TillPrinter } from "./PaidMoment";
import "./receipt.css";
import "./invoicePay.css";

const METHODS: { id: BillMethod; label: string; sub: string; Icon: typeof LuCreditCard }[] = [
  { id: "card", label: "Card", sub: "Visa, Mastercard, Verve", Icon: LuCreditCard },
  { id: "momo", label: "Mobile Money", sub: "MTN, Telecel, AT", Icon: LuSmartphone },
  { id: "bank", label: "Bank transfer", sub: "Our account details", Icon: LuLandmark },
  { id: "apple_pay", label: "Apple Pay", sub: "Face ID or Touch ID", Icon: FaApple },
];

/**
 * The invoice pay page (/pay/:invoiceNumber) in the new design: the paper
 * slip on the left, the ways to pay on the right. Same flow as before: card
 * and Mobile Money open Paystack, bank transfer shows the account details,
 * Apple Pay shows only where Paystack mounts its button. Once paid, the slip
 * prints and is stamped Paid, as on the quote's pay page.
 */
export default function InvoicePay({
  invoice,
  preview,
  paid,
  applePay,
  pay,
  onPaid,
}: {
  invoice: PublicInvoice;
  /** The dashboard's preview: a banner, and no way to pay. */
  preview: boolean;
  /** Paid on this page just now (or Paystack's ?payment=success). */
  paid: boolean;
  /** Apple Pay is switched on for this build (VITE_APPLE_PAY_ENABLED). */
  applePay: boolean;
  /** Opens Paystack; "closed" when the client shuts the window. */
  pay: (channel: InvoiceChannel, network: MomoNetwork | null) => Promise<"paid" | "closed">;
  onPaid: () => void;
}) {
  const id = useId();
  const [method, setMethod] = useState<BillMethod>("card");
  const [network, setNetwork] = useState<MomoNetwork | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Stays false until Paystack confirms the Apple Pay button mounted, so the
  // tile never shows on Chrome or Android, or before the channel is live.
  const [applePayReady, setApplePayReady] = useState(false);
  const titleRef = useRef<ComponentRef<"h1">>(null);
  // Set again on every mount: Strict Mode mounts twice in development.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Paid swaps the ways to pay for the thank-you: keep focus on the page.
  useEffect(() => {
    if (paid) titleRef.current?.focus();
  }, [paid]);
  const onApplePay = useCallback((available: boolean) => setApplePayReady(available), []);

  const amountMinor = Math.round(invoice.total * 100);
  const amount = formatMinor(amountMinor, invoice.currency);
  const alreadyPaid = invoice.status === "paid";
  const done = paid || alreadyPaid;
  const first = (invoice.clientName || "").trim().split(/\s+/)[0];
  const methods = METHODS.filter((m) => m.id !== "apple_pay" || (applePay && applePayReady));
  const payable = !done && !preview;

  const start = async () => {
    if (busy || (method !== "card" && method !== "momo")) return;
    if (method === "momo" && !network) {
      setError("Please select a mobile money network.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await pay(method, method === "momo" ? network : null);
      if (!alive.current) return;
      setBusy(false);
      if (result === "paid") onPaid();
    } catch {
      if (!alive.current) return;
      setBusy(false);
      setError("Failed to load payment. Please try again.");
    }
  };

  const bankRows: [string, string, boolean][] = [
    ["Bank", PAYMENT_CONFIG.bankName, false],
    ["Account name", PAYMENT_CONFIG.bankAccountName, false],
    ["Account number", PAYMENT_CONFIG.bankAccountNumber, true],
    ["Sort code", PAYMENT_CONFIG.bankSortCode, true],
  ];
  const momoRows: [string, string, boolean][] = [
    ["Network", PAYMENT_CONFIG.momoNetwork, false],
    ["Number", PAYMENT_CONFIG.momoNumber, true],
  ];
  const rows = (list: [string, string, boolean][]) =>
    list
      .filter(([, value]) => value)
      .map(([label, value, copy]) =>
        copy ? (
          <CopyRow key={label} label={label} value={value} />
        ) : (
          <div key={label} className="pay-bank-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ),
      );

  return (
    <div className="ivp">
      <div className="pay-intro" data-swap={paid || undefined}>
        <p className="mono muted pay-kicker">{invoice.invoiceNumber}</p>
        <h1 ref={titleRef} tabIndex={-1} className="pay-h1">
          {paid
            ? "Payment received"
            : alreadyPaid
              ? "This invoice is paid"
              : `Pay your invoice${first ? `, ${first}` : ""}`}
        </h1>
        <p className="pay-lede">
          {paid
            ? `Thank you, ${invoice.clientName}. Your payment of ${amount} for ${invoice.invoiceNumber} has been received. You'll receive a confirmation email shortly.`
            : alreadyPaid
              ? "This invoice has already been paid. Thank you!"
              : "Choose how you'd like to pay."}
        </p>
      </div>

      <div className="pay-grid">
        <aside
          className="pay-bill rc-bill"
          data-state={paid ? "paid" : undefined}
          data-status={done ? "paid" : "due"}
          aria-labelledby={`${id}-bill`}
        >
          {paid && <TillPrinter />}
          <div className="pay-feed">
            <div className="pay-paper rc-paper">
              <header className="rc-head">
                <span className="rc-mark">oceaniccoder</span>
                <span className="rc-kind mono">Invoice</span>
              </header>
              {done && (
                <span className="pay-stamp" aria-hidden="true">
                  Paid
                </span>
              )}
              <h2 id={`${id}-bill`} className="pay-bill-label">
                {done ? "Amount paid" : "Amount due"}
              </h2>
              <p className="pay-bill-amount">{amount}</p>
              <dl className="pay-facts">
                <div className="sr-only">
                  <dt>Status</dt>
                  <dd>{done ? "Paid" : "Due"}</dd>
                </div>
                <div>
                  <dt>Invoice</dt>
                  <dd className="mono">{invoice.invoiceNumber}</dd>
                </div>
                <div>
                  <dt>Billed to</dt>
                  <dd>{invoice.clientName}</dd>
                </div>
                {invoice.dueDate && (
                  <div>
                    <dt>Due</dt>
                    <dd>{formatDate(invoice.dueDate)}</dd>
                  </div>
                )}
                {invoice.estimatedDelivery && (
                  <div>
                    <dt>Estimated delivery</dt>
                    <dd>{formatDate(invoice.estimatedDelivery)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        </aside>

        <div className="pay-panel">
          {preview && !done && (
            <section
              className="hl-banner hl-banner-sending ivp-banner"
              aria-labelledby={`${id}-preview`}
            >
              <LuInfo aria-hidden="true" />
              <div>
                <h2 id={`${id}-preview`} className="ivp-banner-title">
                  Preview
                </h2>
                <p>
                  This is the pay page your client sees. The payment options are hidden in the
                  preview.
                </p>
              </div>
            </section>
          )}

          {done && (
            <a className="arrow-link ivp-home" href="/">
              Return to OceanicCoder <LuArrowRight aria-hidden="true" />
            </a>
          )}

          {payable && (
            <>
              <fieldset className="pay-methods">
                <legend id={`${id}-how`} className="pay-sub">
                  Choose how to pay
                </legend>
                <div className="bf-tiles pay-tiles">
                  {methods.map(({ id: m, label, sub, Icon }) => (
                    <label key={m} className="bf-tile pay-tile">
                      <input
                        type="radio"
                        name={`${id}-method`}
                        value={m}
                        checked={method === m}
                        onChange={() => {
                          setMethod(m);
                          setError(null);
                        }}
                      />
                      <Icon className="bf-tile-icon" aria-hidden="true" />
                      <span>{label}</span>
                      <span className="bf-tile-sub">{sub}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <BillCard
                method={method}
                network={network}
                status={busy ? "busy" : undefined}
                amount={amount}
                holder={invoice.clientName}
                quoteNumber={invoice.invoiceNumber}
                invoiceNumber={invoice.invoiceNumber}
                stageLabel="Invoice"
                docLabel="Invoice"
              />

              {method === "momo" && (
                <fieldset className="pay-nets">
                  <legend className="pay-sub">Your network</legend>
                  <div className="pay-net-list">
                    {MOMO_NETWORKS.map((n) => (
                      <label key={n.id} className="bf-tile pay-net">
                        <input
                          type="radio"
                          name={`${id}-net`}
                          value={n.id}
                          checked={network === n.id}
                          onChange={() => {
                            setNetwork(n.id);
                            setError(null);
                          }}
                        />
                        <img
                          className="pay-net-mark"
                          src={NET_BRAND[n.id].logo}
                          alt=""
                          width={36}
                          height={36}
                          aria-hidden="true"
                        />
                        <span>{NET_BRAND[n.id].name}</span>
                        <span className="pay-net-tick" aria-hidden="true">
                          <LuCheck />
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {method === "bank" && (
                <div className="pay-bank">
                  <dl>{rows(bankRows)}</dl>
                  {(PAYMENT_CONFIG.momoNetwork || PAYMENT_CONFIG.momoNumber) && (
                    <>
                      <h3 className="pay-sub ivp-bank-sub">Or send by Mobile Money</h3>
                      <dl>{rows(momoRows)}</dl>
                    </>
                  )}
                  <p className="pay-hint">
                    After you transfer, email us with the subject{" "}
                    <strong className="mono">Payment for {invoice.invoiceNumber}</strong>.
                  </p>
                  <div className="pay-bank-actions">
                    <a
                      className="rd-btn rd-btn-primary"
                      href={`mailto:hello@oceaniccoder.dev?subject=${encodeURIComponent(
                        `Payment for ${invoice.invoiceNumber}`,
                      )}`}
                    >
                      <LuMail aria-hidden="true" /> Email hello@oceaniccoder.dev
                    </a>
                  </div>
                </div>
              )}

              {(method === "card" || method === "momo") && (
                <div className="pay-go">
                  {error && (
                    <p className="pay-note pay-swap" data-tone="error" role="alert">
                      {error}
                    </p>
                  )}
                  <button
                    type="button"
                    className="rd-btn rd-btn-primary pay-btn"
                    onClick={() => void start()}
                    aria-busy={busy || undefined}
                    aria-disabled={busy || undefined}
                  >
                    {busy ? (
                      <>
                        <span className="pay-spin" aria-hidden="true" />
                        Opening the secure window&hellip;
                      </>
                    ) : (
                      `Pay ${amount}`
                    )}
                  </button>
                  <p className="pay-hint pay-safe">
                    <LuLock aria-hidden="true" />
                    Paystack handles your card and Mobile Money details. We never see them.
                  </p>
                </div>
              )}
            </>
          )}

          {/* Mounted while Apple Pay is on, and only hidden: Paystack's
              paymentRequest() has to run to learn whether Apple Pay is
              available, and it puts its button in the container as it does.
              Not mounted at all while it's off, so its script never loads. */}
          {payable && applePay && (
            <div className="pay-go" hidden={method !== "apple_pay"}>
              <ApplePayPayment invoice={invoice} onSuccess={onPaid} onAvailability={onApplePay} />
              <p className="pay-hint pay-safe">
                <LuLock aria-hidden="true" />
                Paystack handles your Apple Pay payment. We never see your card.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
