import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import QuoteShell, { QuoteCard, QuoteError, QuoteLoading } from "@/components/Quote/QuoteShell";
import { LockedDocument } from "@/components/Access/DocumentAccessGate";
import { openPaystack, type CheckoutAttempt } from "@/components/Quote/paystackCheckout";
import { planAccessTarget } from "@/services/api/access";
import { isLockedError, QuoteApiError } from "@/services/api/quotes";
import {
  cancelPlan,
  checkPlanPayment,
  choosePlan,
  fetchPlanPage,
  payPlan,
  switchPlanMethod,
  type PlanChoice,
  type PlanMethod,
  type PlanPage,
  type PlanPaymentState,
  type PlanRef,
} from "@/services/api/maintenancePlan";
import PlanChooser from "./PlanChooser";
import PlanStatus, { type PayRequest } from "./PlanStatus";

const POLL_MS = 4000;
const POLL_TRIES = 75; // 5 minutes

type Load =
  | { kind: "loading" }
  | { kind: "ok"; page: PlanPage }
  | { kind: "locked" }
  | { kind: "inactive"; message: string }
  | { kind: "error"; message: string };

const PAYMENT_WORDS: Record<PlanPaymentState | "checking" | "slow", string> = {
  checking: "Checking your payment…",
  paid: "Payment received. Your plan is active.",
  pending: "Checking your payment…",
  failed: "The payment didn't go through, so nothing was charged. You can try again.",
  duplicate: "This period was already paid, so this payment will be refunded. I'll be in touch.",
  slow: "We haven't seen the payment yet. If you were charged, it will show here within a few minutes.",
};

const OPEN = ["scheduled", "active", "overdue"];
const SWITCHED_TO_CARD =
  "Done. Your next payment is made by card on this page, which saves the card.";
const SWITCHED_TO_INVOICE = "Done. You'll get an invoice by email before each payment.";

/**
 * /plan/:quoteId?s= — the client chooses a maintenance plan, pays its
 * periods when they are due, switches card or invoice and cancels. Behind the quote's emailed code; ?preview=admin shows it to
 * the owner without acting.
 */
export default function MaintenancePlanPage() {
  const { quoteId = "" } = useParams();
  const [params] = useSearchParams();
  const s = params.get("s") || "";
  const admin = params.get("preview") === "admin";
  const ref: PlanRef = useMemo(() => ({ id: quoteId, s }), [quoteId, s]);
  const target = useMemo(() => planAccessTarget(ref), [ref]);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const problemRef = useRef<ComponentRef<"p">>(null);
  const [payment, setPayment] = useState<keyof typeof PAYMENT_WORDS | null>(null);
  const [checkRef, setCheckRef] = useState<string | null>(params.get("reference"));
  const attemptRef = useRef<CheckoutAttempt | null>(null);
  const titleRef = useRef<ComponentRef<"h1">>(null);
  // Starting or cancelling swaps the form for the plan's status: move focus
  // to the heading so it isn't lost with the button that was pressed.
  const [focusTitle, setFocusTitle] = useState(0);

  const reload = useCallback(async () => {
    try {
      setLoad({ kind: "ok", page: await fetchPlanPage(ref, { admin }) });
    } catch (err) {
      if (isLockedError(err)) setLoad({ kind: "locked" });
      else if (err instanceof QuoteApiError && err.inactive)
        setLoad({ kind: "inactive", message: err.message });
      else
        setLoad({
          kind: "error",
          message: err instanceof Error ? err.message : "We couldn't load your plan.",
        });
    }
  }, [ref, admin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(
    () => () => {
      if (attemptRef.current) attemptRef.current.stopped = true;
    },
    [],
  );

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus();
  }, [focusTitle]);

  // A failed action disables then re-enables its button, which drops focus:
  // take it to the error instead.
  useEffect(() => {
    if (problem) problemRef.current?.focus();
  }, [problem]);

  const ready = load.kind === "ok";
  // Back from Paystack (or its window said paid): watch the payment settle.
  // It waits for the page so the live region exists before it speaks.
  useEffect(() => {
    if (!checkRef || !ready) return;
    let stopped = false;
    setPayment("checking");
    const poll = async (tries: number): Promise<void> => {
      const result = await checkPlanPayment(ref, checkRef).catch(() => null);
      if (stopped) return;
      const state = result ? result.state : "pending";
      if (state !== "pending") {
        setPayment(state);
        if (state === "paid") void reload();
        return;
      }
      if (tries >= POLL_TRIES) {
        setPayment("slow");
        return;
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (!stopped) return poll(tries + 1);
    };
    void poll(1);
    return () => {
      stopped = true;
    };
  }, [checkRef, ref, reload, ready]);

  const fail = (err: unknown, fallback: string) => {
    setBusy(false);
    if (isLockedError(err)) {
      setLoad({ kind: "locked" });
      return;
    }
    setProblem(err instanceof Error ? err.message : fallback);
  };

  const choose = async (choice: PlanChoice) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await choosePlan(ref, choice);
      await reload();
      setBusy(false);
      setFocusTitle((n) => n + 1);
    } catch (err) {
      fail(err, "We couldn't start your plan.");
    }
  };

  const pay = async (req: PayRequest) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    if (attemptRef.current) attemptRef.current.stopped = true;
    const attempt: CheckoutAttempt = { stopped: false };
    attemptRef.current = attempt;
    let started: Awaited<ReturnType<typeof payPlan>>;
    try {
      started = await payPlan(ref, req);
    } catch (err) {
      if (!attempt.stopped) fail(err, "We couldn't start the payment.");
      return;
    }
    await openPaystack(started, attempt, {
      onSlow: () => undefined,
      onPaid: () => {
        setBusy(false);
        setCheckRef(started.reference);
      },
      onCancel: () => {
        setBusy(false);
        setProblem(
          "Payment window closed. Nothing was charged. You can try again when you're ready.",
        );
      },
      onError: () => {
        setBusy(false);
        setProblem("The payment window had a problem. Please try again.");
      },
      isPaid: async () => {
        const result = await checkPlanPayment(ref, started.reference).catch(() => null);
        return Boolean(result && result.state === "paid");
      },
    });
  };

  const cancel = async () => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await cancelPlan(ref);
      await reload();
      setBusy(false);
      setFocusTitle((n) => n + 1);
    } catch (err) {
      fail(err, "We couldn't cancel your plan.");
    }
  };

  const switchMethod = async (method: PlanMethod, consent?: boolean) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    try {
      await switchPlanMethod(ref, consent ? { method, consent } : { method });
      await reload();
      setNotice(method === "card" ? SWITCHED_TO_CARD : SWITCHED_TO_INVOICE);
      setBusy(false);
      setFocusTitle((n) => n + 1);
    } catch (err) {
      fail(err, "We couldn't change how you pay.");
    }
  };

  if (load.kind === "loading")
    return (
      <QuoteShell title="Maintenance plan" width="narrow">
        <QuoteLoading label="Loading your plan…" />
      </QuoteShell>
    );
  if (load.kind === "locked")
    return (
      <QuoteShell title="Open your plan" width="narrow">
        <LockedDocument target={target} onUnlocked={reload} onRetry={reload} admin={admin} />
      </QuoteShell>
    );
  if (load.kind === "inactive")
    return (
      <QuoteShell title="Maintenance plan" width="narrow">
        <QuoteError title="This link is no longer active" message={load.message} />
      </QuoteShell>
    );
  if (load.kind === "error")
    return (
      <QuoteShell title="Maintenance plan" width="narrow">
        <QuoteError message={load.message} onRetry={reload} />
      </QuoteShell>
    );

  const { page } = load;
  const plan = page.plan && OPEN.includes(page.plan.status) ? page.plan : null;
  const paused = page.billing === "off";
  // A payment is still being confirmed: paying again would charge twice.
  const checking = payment === "checking" || payment === "pending";

  return (
    <QuoteShell title="Maintenance plan" width="narrow">
      <QuoteCard>
        <div className="space-y-6">
          <header className="space-y-1">
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="text-2xl font-bold text-[var(--text-primary)] focus:outline-none"
            >
              {plan ? "Your maintenance plan" : "Choose a maintenance plan"}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {page.title} · {page.quoteNumber}
            </p>
          </header>

          {admin && (
            <p className="rounded-xl p-3 text-sm bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
              Preview only: the client chooses, pays and cancels here.
            </p>
          )}
          {paused && (
            <p
              role="status"
              className="rounded-xl p-3 text-sm bg-[var(--bg-tertiary)] text-[var(--text-primary)]"
            >
              Plan sign-ups and payments are paused right now. Please check back later.
            </p>
          )}
          <div aria-live="polite">
            {notice && (
              <p className="rounded-xl p-3 font-semibold bg-[var(--bg-tertiary)] text-[var(--text-primary)]">
                {notice}
              </p>
            )}
            {payment && (
              <p className="rounded-xl p-3 font-semibold bg-[var(--bg-tertiary)] text-[var(--text-primary)]">
                {PAYMENT_WORDS[payment]}
              </p>
            )}
          </div>
          {page.plan && page.plan.status === "stopped" && !plan && (
            <p className="text-[var(--text-secondary)]">
              Your previous plan stopped because a payment wasn&apos;t made. You can choose a plan
              again.
            </p>
          )}
          {page.plan && page.plan.status === "cancelled" && !plan && (
            <p className="text-[var(--text-secondary)]">
              Your previous plan is cancelled. You can choose a plan again.
            </p>
          )}

          {plan ? (
            <PlanStatus
              page={page}
              plan={plan}
              busy={busy}
              payDisabled={admin || paused || checking}
              preview={admin}
              paused={paused}
              onPay={pay}
              onCancel={cancel}
              onSwitch={switchMethod}
            />
          ) : paused ? null : (
            <PlanChooser page={page} busy={busy} disabled={admin} onChoose={choose} />
          )}

          <div>
            {problem && (
              <p
                ref={problemRef}
                tabIndex={-1}
                role="alert"
                className="font-semibold text-[var(--status-failed-text)] focus:outline-none"
              >
                {problem}
              </p>
            )}
          </div>
        </div>
      </QuoteCard>
    </QuoteShell>
  );
}
