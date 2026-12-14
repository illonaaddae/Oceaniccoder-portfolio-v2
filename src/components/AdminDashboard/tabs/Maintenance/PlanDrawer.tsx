import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  LuBan,
  LuCalendar,
  LuCalendarCheck,
  LuCircleCheck,
  LuCreditCard,
  LuHash,
  LuHistory,
  LuMail,
  LuReceipt,
  LuSend,
  LuStickyNote,
  LuWrench,
} from "react-icons/lu";
import {
  cancelPlanAdmin,
  markPlanPaid,
  planDetail,
  sendPlanLink,
  type ManualMethod,
  type PlanDetail,
  type PlanKey,
  type PlanRow,
} from "@/services/api/maintenanceAdmin";
import { formatMinor } from "@/utils/quoteMath";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "../../ConfirmContext";
import { DrawerSection } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { Alert, DrawerSummary, Facts, focusNext, type Fact } from "../shared/listKit";
import { day, nextLine, payingBy, price, statusOf, TONE } from "./planLabels";

const OPEN = ["scheduled", "active", "overdue"];
const METHODS: { value: ManualMethod; label: string }[] = [
  { value: "bank", label: "Bank transfer" },
  { value: "momo", label: "Mobile Money" },
  { value: "cash", label: "Cash" },
];
const PAY_STATUS: Record<string, { label: string; tone?: "ok" | "warn" | "danger" }> = {
  success: { label: "Paid", tone: "ok" },
  pending: { label: "Pending", tone: "warn" },
  failed: { label: "Failed", tone: "danger" },
  duplicate: { label: "Duplicate", tone: "danger" },
};
const METHOD_NAME: Record<string, string> = {
  card: "Card",
  bank: "Bank transfer",
  momo: "Mobile Money",
  cash: "Cash",
  invoice: "Invoice",
};

/**
 * The open plan's state and the owner's actions on it: send the pay link
 * again, mark a period paid, cancel. Every action is ignored while another
 * runs. A result is toasted, read out in the drawer, and focus goes to the
 * summary; the list reloads behind.
 */
export function usePlanActions({
  row,
  summaryRef,
  onChanged,
}: {
  row: PlanRow | undefined;

  summaryRef: RefObject<HTMLDivElement | null>;
  onChanged: () => Promise<void> | void;
}) {
  const confirm = useConfirm();
  const { toast } = useDash();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [status, setStatus] = useState("");
  const formId = useId();
  const busyRef = useRef(false);
  const markPaidRef = useRef<HTMLButtonElement>(null);

  const quoteId = row?.quoteId;
  const planRecordId = row?.plan.id;
  const load = useCallback(async () => {
    if (!quoteId || !planRecordId) return;
    try {
      setDetail(await planDetail({ quoteId, planRecordId }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load this plan.");
    }
  }, [quoteId, planRecordId]);

  useEffect(() => {
    setDetail(null);
    void load();
  }, [load]);

  const plan = detail?.row.plan ?? row?.plan;
  const canAct = !!detail && detail.row.current && OPEN.includes(detail.row.plan.status);
  const cancellable = canAct && !plan?.cancelAt;

  const run = async (
    action: (key: PlanKey) => Promise<PlanDetail>,
    done: (result: PlanDetail) => string,
    working: string,
  ): Promise<boolean> => {
    if (busyRef.current || !quoteId || !planRecordId) return false;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    // Progress is read out here; the result is the toast's to announce (it stays live).
    setStatus(working);
    try {
      const result = await action({ quoteId, planRecordId });
      setDetail(result);
      const text = done(result);
      if (result.emailed === false) toast.error(text);
      else toast.success(text);
      setPaying(false);
      focusNext(summaryRef);
      void onChanged();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      // Refused because the plan changed (paid, cancelled, charging): show it as it is now.
      if ((err as { status?: number }).status === 409) {
        void load();
        void onChanged();
      }
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
      setStatus("");
    }
  };

  const sendLink = () =>
    run(
      (k) => sendPlanLink(k),
      () => "Pay link sent to the client.",
      "Sending the pay link…",
    );

  const cancel = async () => {
    if (busyRef.current || !row || !plan) return;
    const ok = await confirm({
      message: `Cancel ${row.clientName}'s ${plan.name} plan?`,
      description:
        plan.status === "active" && plan.periodsPaid > 0
          ? `It keeps running until ${day(plan.paidThrough)}, then ends. The saved card is forgotten and the client is emailed.`
          : "It ends now. The saved card is forgotten and the client is emailed.",
      confirmLabel: "Cancel plan",
      cancelLabel: "Keep plan",
      variant: "danger",
    });
    if (ok)
      await run(
        (k) => cancelPlanAdmin(k),
        (r) =>
          r.emailed === false
            ? "Plan cancelled, but the email to the client didn't send. Let them know."
            : "Plan cancelled. The client was emailed.",
        "Cancelling the plan…",
      );
  };

  const markPaid = (method: ManualMethod, reference: string) =>
    run(
      (k) => markPlanPaid(k, { method, reference }),
      () => "Payment recorded and the plan restarted.",
      "Recording the payment…",
    );

  const togglePaying = () => {
    if (!busyRef.current) setPaying((v) => !v);
  };

  const reset = () => {
    setError(null);
    setPaying(false);
    setStatus("");
  };

  return {
    detail,
    plan,
    busy,
    error,
    clearError: () => setError(null),
    paying,
    togglePaying,
    // The form held focus: put it back on the button that opened it.
    closePaying: () => {
      setPaying(false);
      focusNext(markPaidRef);
    },
    markPaidRef,
    formId,
    status,
    canAct,
    cancellable,
    sendLink,
    cancel,
    markPaid,
    reset,
  };
}

export type PlanActions = ReturnType<typeof usePlanActions>;

/** The drawer's buttons on an open plan. aria-disabled while busy, so focus stays put. */
export function PlanFooter({ actions }: { actions: PlanActions }) {
  const a = actions;
  return (
    <>
      {!a.plan?.cancelAt && (
        <button
          ref={a.markPaidRef}
          type="button"
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={a.busy || undefined}
          aria-expanded={a.paying}
          aria-controls={a.paying ? a.formId : undefined}
          onClick={a.togglePaying}
        >
          <LuCircleCheck aria-hidden="true" /> Mark paid
        </button>
      )}
      <button
        type="button"
        className="rd-btn rd-btn-secondary cw-btn"
        aria-disabled={a.busy || undefined}
        onClick={() => void a.sendLink()}
      >
        <LuSend aria-hidden="true" /> Send pay link again
      </button>
      {a.cancellable && (
        <button
          type="button"
          className="cw-delete lp-end"
          aria-disabled={a.busy || undefined}
          onClick={() => void a.cancel()}
        >
          <LuBan aria-hidden="true" /> Cancel plan
        </button>
      )}
    </>
  );
}

/** Everything in the drawer above its buttons. */
export function PlanBody({
  row,
  actions,
  theme,
  summaryRef,
}: {
  row: PlanRow;
  actions: PlanActions;
  theme: "light" | "dark";

  summaryRef: RefObject<HTMLDivElement | null>;
}) {
  const a = actions;
  const view = a.detail?.row ?? row;
  const plan = view.plan;
  const status = statusOf(view);

  const maybeFacts: (Fact | null)[] = [
    { icon: LuWrench, label: "Plan", value: plan.name },
    { icon: LuCreditCard, label: "Paying by", value: payingBy(plan) },
    plan.clientEmail
      ? {
          icon: LuMail,
          label: "Email",
          value: (
            <a className="lp-link" href={`mailto:${plan.clientEmail}`}>
              {plan.clientEmail}
            </a>
          ),
        }
      : null,
    {
      icon: LuCalendar,
      label: plan.status === "scheduled" ? "Starts" : "Started",
      value: day(plan.startedAt ?? plan.startsOn),
    },
    { icon: LuHash, label: "Periods paid", value: String(plan.periodsPaid) },
    plan.paidThrough
      ? { icon: LuCalendarCheck, label: "Paid through", value: day(plan.paidThrough) }
      : null,
    plan.cancelAt ? { icon: LuBan, label: "Ends on", value: day(plan.cancelAt) } : null,
    plan.note ? { icon: LuStickyNote, label: "Note", value: plan.note } : null,
  ];
  const facts = maybeFacts.filter((f): f is Fact => f !== null);

  return (
    <>
      <DrawerSummary figure={price(plan)} focusRef={summaryRef}>
        <span className="cw-status" data-tone={TONE[status.tone]}>
          {status.label}
        </span>
        <span>{nextLine(view)}</span>
      </DrawerSummary>
      <p className="sr-only" role="status">
        {a.status}
      </p>
      {a.error && (
        <Alert focus onDismiss={a.clearError}>
          {a.error}
        </Alert>
      )}
      {a.canAct && a.paying && (
        <MarkPaidForm
          id={a.formId}
          amount={formatMinor(plan.amountMinor, plan.currency)}
          period={plan.periodsPaid + 1}
          busy={a.busy}
          theme={theme}
          onSubmit={a.markPaid}
          onCancel={a.closePaying}
        />
      )}

      <DrawerSection icon={LuWrench} title="Plan">
        <Facts label={`Plan details for ${row.clientName}`} facts={facts} />
      </DrawerSection>

      <DrawerSection icon={LuReceipt} title="Payments">
        {!a.detail ? (
          <p className="cw-meta">Loading…</p>
        ) : a.detail.payments.length === 0 ? (
          <p className="cw-meta">No payments yet.</p>
        ) : (
          // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
          <ul role="list" className="mt-pays">
            {a.detail.payments.map((p) => {
              const s = PAY_STATUS[p.status] ?? { label: p.status };
              return (
                <li key={p.id} className="mt-pay">
                  <span className="mt-pay-text">
                    <span className="mt-pay-main">
                      Period {p.period} · {formatMinor(p.amountMinor, p.currency)}
                    </span>
                    <span className="cw-meta">
                      {[
                        METHOD_NAME[p.method] ?? p.method,
                        day(p.paidAt ?? p.createdAt),
                        p.bankReference && `ref ${p.bankReference}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="cw-meta lp-mono">{p.paystackReference}</span>
                  </span>
                  <span className="cw-status" data-tone={s.tone}>
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </DrawerSection>

      <DrawerSection icon={LuHistory} title="What happened">
        {!a.detail ? (
          <p className="cw-meta">Loading…</p>
        ) : a.detail.events.length === 0 ? (
          <p className="cw-meta">Nothing yet.</p>
        ) : (
          // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
          <ol role="list" className="mt-events">
            {a.detail.events.map((e) => (
              <li key={`${e.at}-${e.text}`}>
                <span className="mt-event-day">{day(e.at)}</span>
                <span>{e.text}</span>
              </li>
            ))}
          </ol>
        )}
      </DrawerSection>
    </>
  );
}

/** Record a payment made outside the pay link: how, and its reference. */
function MarkPaidForm({
  id,
  amount,
  period,
  busy,
  theme,
  onSubmit,
  onCancel,
}: {
  id: string;
  amount: string;
  period: number;
  busy: boolean;
  theme: "light" | "dark";
  onSubmit: (method: ManualMethod, reference: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [method, setMethod] = useState<ManualMethod>("bank");
  const [reference, setReference] = useState("");
  const [refError, setRefError] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const methodId = useId();
  const refId = useId();
  const refErrorId = useId();

  // Bring the form into view and put focus on it, so it is heard and seen.
  useLayoutEffect(() => {
    formRef.current?.scrollIntoView?.({ block: "nearest" });
    formRef.current?.focus();
  }, []);

  return (
    <form
      ref={formRef}
      id={id}
      className="lp-form"
      aria-labelledby={titleId}
      aria-busy={busy || undefined}
      tabIndex={-1}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!reference.trim()) {
          setRefError(true);
          refInput.current?.focus();
          return;
        }
        setRefError(false);
        void onSubmit(method, reference.trim());
      }}
    >
      <h3 id={titleId} className="lp-form-title">
        Record a payment for period {period}
      </h3>
      <p className="lp-form-text">
        For money that came in outside the pay link. It records {amount} and restarts the plan.
      </p>
      <div className="lp-form-row">
        <div className="lp-form-field">
          <span id={methodId} className="lp-label">
            Paid by
          </span>
          <CustomSelect
            value={method}
            onChange={(v) => setMethod(v as ManualMethod)}
            options={METHODS}
            theme={theme}
            labelId={methodId}
          />
        </div>
        <div className="lp-form-field">
          <label htmlFor={refId} className="lp-label">
            Reference
          </label>
          <input
            id={refId}
            ref={refInput}
            className="dash-field"
            data-mono=""
            aria-invalid={refError || undefined}
            aria-describedby={refError ? refErrorId : undefined}
            value={reference}
            maxLength={80}
            onChange={(e) => {
              setReference(e.target.value);
              if (e.target.value.trim()) setRefError(false);
            }}
          />
          {refError && (
            <p id={refErrorId} className="lp-field-error">
              Enter the transfer reference.
            </p>
          )}
        </div>
      </div>
      <div className="lp-form-actions">
        <button
          type="submit"
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={busy || undefined}
        >
          <LuCircleCheck aria-hidden="true" />
          {busy ? "Saving…" : `Record ${amount} for period ${period}`}
        </button>
        <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
