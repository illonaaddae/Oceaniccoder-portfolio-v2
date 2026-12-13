import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { apiUrl } from "@/utils/apiUrl";
import { docAccessTarget } from "@/services/api/access";
import { LockedDocument } from "@/components/Access/DocumentAccessGate";
import { claimLinkOnce } from "@/components/Access/claimLinkOnce";
import QuoteShell, { QuoteError, QuoteLoading } from "@/components/Quote/QuoteShell";
import InvoicePay from "@/redesign/pay/InvoicePay";
import { PAYMENT_CONFIG } from "@/config/payment";
import type { MomoNetwork } from "./MomoNetworkPicker";
import { openInvoicePaystack, type InvoiceChannel, type PublicInvoice } from "./invoicePay";

type FetchError = "timeout" | "busy" | { title: string; message: string };

// An unsigned link (an email from before signed links) sends no s; doc-access
// and get-invoice answer it with the usual 404.
const invoiceLocator = (number: string, signature: string | null) =>
  signature
    ? { kind: "invoice" as const, number, s: signature }
    : { kind: "invoice" as const, number };

// ---- Main page ----
const PaymentPage: React.FC = () => {
  const { invoiceNumber } = useParams<{ invoiceNumber: string }>();
  const [searchParams] = useSearchParams();
  const isSuccessParam = searchParams.get("payment") === "success";
  // The pay link's signature; get-invoice answers 404 without a valid one.
  const signature = searchParams.get("s");
  // The dashboard's preview link: the server checks the admin session instead
  // of an unlock, and the page takes no payment.
  const admin = searchParams.get("preview") === "admin";

  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [slowWarning, setSlowWarning] = useState(false);
  const [fetchError, setFetchError] = useState<FetchError | null>(null);
  // No unlock for this invoice in this browser. cookieBlocked: it was just
  // signed in and is still locked, so the browser dropped the cookie.
  const [locked, setLocked] = useState<{ cookieBlocked: boolean } | null>(null);
  // Set when the code screen has just signed this browser in.
  const justUnlocked = useRef(false);
  const target = useMemo(
    () => docAccessTarget(invoiceLocator(invoiceNumber ?? "", signature)),
    [invoiceNumber, signature],
  );
  const [paid, setPaid] = useState(false);

  const isSuccess = isSuccessParam || paid;
  // The banner shows and nothing can be paid when either side says preview.
  const preview = admin || invoice?.preview === true;

  // Payment record creation + invoice "paid" status update are owned by
  // `/api/paystack-webhook` (server-side, atomic). Client only flips UI to
  // success view here — webhook fires async from Paystack and writes both
  // invoice.status="paid" and a payments collection row.
  const handlePaymentSuccess = useCallback(() => {
    setPaid(true);
  }, []);

  const pay = useCallback(
    (channel: InvoiceChannel, network: MomoNetwork | null) =>
      invoice ? openInvoicePaystack(invoice, channel, network) : Promise.resolve("closed" as const),
    [invoice],
  );

  const doFetch = useCallback(async () => {
    if (!invoiceNumber) return;
    setLoading(true);
    setFetchError(null);
    setLocked(null);
    setInvoice(null);
    setSlowWarning(false);
    let signedIn = justUnlocked.current;
    justUnlocked.current = false;

    // The waking note covers a slow claim too (a cold start answers it first).
    const slowTimer = window.setTimeout(() => setSlowWarning(true), 4000);
    // The preview never claims the client's link code. The claim waits for the
    // page to be visible and has its own time limit, so the lookup's starts after it.
    if (
      !admin &&
      (await claimLinkOnce("invoice", invoiceNumber, () =>
        docAccessTarget(invoiceLocator(invoiceNumber, signature)),
      ))
    )
      signedIn = true;

    const controller = new AbortController();
    const killTimer = window.setTimeout(() => controller.abort(), 15000);

    const query = new URLSearchParams({ number: invoiceNumber });
    if (signature) query.set("s", signature);
    if (admin) query.set("admin", "1");

    try {
      const res = await fetch(apiUrl(`/api/get-invoice?${query.toString()}`), {
        signal: controller.signal,
      });
      const data = (await res.json()) as PublicInvoice & { error?: string; locked?: boolean };

      if (res.status === 429) {
        setFetchError("busy");
        return;
      }
      if (res.status === 401 && data.locked) {
        setLocked({ cookieBlocked: signedIn });
        return;
      }
      if (!res.ok) {
        setFetchError({
          title: res.status === 404 ? "Invoice not found" : "Something went wrong",
          message: data.error ?? "Invoice not found.",
        });
        return;
      }

      setInvoice(data);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setFetchError("timeout");
      } else {
        setFetchError({
          title: "Something went wrong",
          message: "Could not load invoice. Please check the link and try again.",
        });
      }
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(killTimer);
      setLoading(false);
      setSlowWarning(false);
    }
  }, [invoiceNumber, signature, admin]);

  useEffect(() => {
    void doFetch();
  }, [doFetch]);

  /** The code screen signed the browser in: load the invoice. */
  const unlocked = useCallback(() => {
    justUnlocked.current = true;
    void doFetch();
  }, [doFetch]);

  // Nothing about the invoice before an unlock, not even its number. The
  // code screen's colours live under QuoteShell's .quote-ui. Opening another
  // invoice reloads, which unmounts this; the key keeps the screen fresh if
  // the link ever changes without a reload.
  if (locked)
    return (
      <QuoteShell title="Open your invoice" width="narrow">
        <LockedDocument
          key={`${invoiceNumber}:${signature ?? ""}`}
          target={target}
          onUnlocked={unlocked}
          onRetry={() => void doFetch()}
          admin={admin}
          cookieBlocked={locked.cookieBlocked}
        />
      </QuoteShell>
    );

  // QuoteShell gives the page the client documents' small header (logo home
  // link, email, theme toggle); the site's navbar and footer are left out on
  // /pay/ (MainLayout).
  if (loading)
    return (
      <QuoteShell title="Invoice">
        <QuoteLoading label="Loading your invoice…" />
        {slowWarning && (
          <p className="pay-hint" role="status">
            Server is waking up. This takes a few seconds on first load...
          </p>
        )}
      </QuoteShell>
    );

  if (fetchError || !invoice)
    return (
      <QuoteShell title="Invoice" width="narrow">
        {fetchError === "timeout" ? (
          <QuoteError
            title="Server is starting up"
            message="The payment server was asleep and is taking longer than usual to wake up. Try again. It should load immediately now."
            onRetry={() => void doFetch()}
          />
        ) : fetchError === "busy" ? (
          <QuoteError
            title="Too many requests"
            message="This page was loaded too many times in a short while. Wait a few minutes, then reload it."
          />
        ) : (
          <QuoteError
            title={fetchError ? fetchError.title : "Something went wrong"}
            message={
              fetchError
                ? fetchError.message
                : "Could not load invoice. Please check the link and try again."
            }
          />
        )}
      </QuoteShell>
    );

  return (
    <QuoteShell title={`Invoice ${invoice.invoiceNumber}`}>
      <InvoicePay
        invoice={invoice}
        preview={preview}
        paid={isSuccess}
        applePay={PAYMENT_CONFIG.applePayEnabled}
        pay={pay}
        onPaid={handlePaymentSuccess}
      />
    </QuoteShell>
  );
};

export default PaymentPage;
