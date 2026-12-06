import { loadPaystackV2 } from "@/utils/paystackV2";

/** When to offer Paystack's own page, and when to go there, if its window never shows. */
export const SLOW_WINDOW_MS = 3000;
export const HOSTED_FALLBACK_MS = 8000;
const WATCH_EVERY_MS = 4000;
const WATCH_TRIES = 60;

export interface StartedCheckout {
  accessCode: string;
  authorizationUrl: string;
  reference: string;
}

/** One payment attempt; a newer attempt (or leaving the page) sets stopped. */
export interface CheckoutAttempt {
  stopped: boolean;
}

export interface CheckoutHandlers {
  /** Paystack's own page to offer while its window is slow; null to hide it. */
  onSlow: (hostedUrl: string | null) => void;
  /** Paystack reported success, or our own check saw the payment. */
  onPaid: () => void;
  onCancel: () => void;
  onError: () => void;
  /** Looks the payment up ourselves; true once it is paid. */
  isPaid: () => Promise<boolean>;
}

/**
 * Opens Paystack Inline v2 for a transaction started on the server, with the
 * safety nets the quote checkout uses: a 4-second check of our own in case
 * the success callback never fires, Paystack's hosted page offered after 3 s
 * and opened after 8 s unless its window loads (privacy browsers can block
 * it), and the hosted page straight away if the script can't load.
 */
export async function openPaystack(
  started: StartedCheckout,
  attempt: CheckoutAttempt,
  h: CheckoutHandlers,
): Promise<void> {
  const watch = async (tries = 0): Promise<void> => {
    if (attempt.stopped || tries > WATCH_TRIES) return;
    await new Promise((r) => setTimeout(r, WATCH_EVERY_MS));
    if (attempt.stopped) return;
    const paid = await h.isPaid().catch(() => false);
    if (attempt.stopped) return;
    if (paid) {
      attempt.stopped = true;
      h.onPaid();
      return;
    }
    return watch(tries + 1);
  };
  void watch();
  // The clock starts before the script loads, so a stalled load is covered too.
  let loaded = false;
  const timers = [
    setTimeout(() => {
      if (!attempt.stopped && !loaded) h.onSlow(started.authorizationUrl);
    }, SLOW_WINDOW_MS),
    setTimeout(() => {
      if (attempt.stopped || loaded) return;
      attempt.stopped = true;
      window.location.assign(started.authorizationUrl);
    }, HOSTED_FALLBACK_MS),
  ];
  const settle = () => {
    loaded = true;
    timers.forEach(clearTimeout);
    h.onSlow(null);
  };
  try {
    const popup = await loadPaystackV2();
    if (attempt.stopped) return;
    popup.resumeTransaction(started.accessCode, {
      onLoad: settle,
      onSuccess: () => {
        settle();
        if (attempt.stopped) return;
        attempt.stopped = true;
        h.onPaid();
      },
      onCancel: () => {
        settle();
        if (attempt.stopped) return;
        attempt.stopped = true;
        h.onCancel();
      },
      onError: () => {
        settle();
        if (attempt.stopped) return;
        attempt.stopped = true;
        h.onError();
      },
    });
  } catch {
    // The popup script was blocked or offline: use Paystack's hosted page instead.
    attempt.stopped = true;
    window.location.assign(started.authorizationUrl);
  }
}
