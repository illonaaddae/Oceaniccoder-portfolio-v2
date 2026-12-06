import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatMinor } from "@/utils/quoteMath";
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
import { useConfirm } from "../../ConfirmContext";
import { StatusPill } from "../shared/StatusPill";
import { day } from "./planLabels";

const btn =
  "inline-flex min-h-11 items-center justify-center rounded-lg border px-4 text-sm font-semibold transition hover:bg-[var(--accent-teal-subtle)] aria-disabled:cursor-not-allowed aria-disabled:opacity-60";
const btnStyle = { borderColor: "var(--border-subtle)", color: "var(--text-primary)" };
const field =
  "min-h-11 w-full rounded-lg border px-3 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border-[var(--border-subtle)]";
const OPEN = ["scheduled", "active", "overdue"];
const METHODS: { value: ManualMethod; label: string }[] = [
  { value: "bank", label: "Bank transfer" },
  { value: "momo", label: "Mobile Money" },
  { value: "cash", label: "Cash" },
];
const PAYMENT_TONE: Record<string, "success" | "pending" | "failed" | "neutral"> = {
  success: "success",
  pending: "pending",
  failed: "failed",
  duplicate: "failed",
};

/**
 * One plan opened in the Maintenance tab: its payments, what happened, and
 * the owner's actions (send the pay link again, mark a period paid, cancel).
 * Buttons use aria-disabled while busy, so focus stays on them.
 */
export default function PlanDetailPanel({
  row,
  id,
  onChanged,
}: {
  row: PlanRow;
  id: string;
  onChanged: () => void;
}) {
  const key: PlanKey = { quoteId: row.quoteId, planRecordId: row.plan.id };
  const confirm = useConfirm();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState<ManualMethod>("bank");
  const [reference, setReference] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const refId = useId();
  const methodId = useId();

  const load = useCallback(async () => {
    try {
      setDetail(await planDetail({ quoteId: row.quoteId, planRecordId: row.plan.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load this plan.");
    }
  }, [row.quoteId, row.plan.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  /** Runs one action; true when it worked. */
  const run = async (action: () => Promise<PlanDetail>, done: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      setDetail(await action());
      setStatus(done);
      onChanged();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const plan = detail ? detail.row.plan : row.plan;
  const open = detail ? detail.row.current && OPEN.includes(plan.status) : false;
  const cancellable = open && !plan.cancelAt;

  const cancel = async () => {
    const ok = await confirm({
      message: `Cancel ${row.clientName}'s ${plan.name} plan?`,
      description:
        plan.status === "active" && plan.periodsPaid > 0
          ? `It keeps running until ${day(plan.paidThrough)}, then ends. The saved card is forgotten and the client is emailed.`
          : "It ends now. The saved card is forgotten and the client is emailed.",
      confirmLabel: "Cancel plan",
      variant: "danger",
    });
    if (ok) await run(() => cancelPlanAdmin(key), "Plan cancelled. The client was emailed.");
  };

  const markPaid = async (e: FormEvent) => {
    e.preventDefault();
    if (!reference.trim()) {
      setError("Enter the transfer reference.");
      return;
    }
    const ok = await run(
      () => markPlanPaid(key, { method, reference: reference.trim() }),
      "Payment recorded. The client was sent a receipt.",
    );
    if (ok) {
      setPaying(false);
      setReference("");
    }
  };

  return (
    <div id={id} className="space-y-5 border-t pt-4 border-[var(--border-subtle)]">
      <div aria-live="polite" className="text-sm font-semibold text-[var(--text-primary)]">
        {status}
      </div>
      {error && (
        <div
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="text-sm font-semibold text-[var(--status-failed-text)] focus:outline-none"
        >
          {error}
        </div>
      )}

      {open && (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={btn}
            style={btnStyle}
            aria-disabled={busy}
            onClick={() => run(() => sendPlanLink(key), "Pay link sent to the client.")}
          >
            Send pay link again
          </button>
          {!plan.cancelAt && (
            <button
              type="button"
              className={btn}
              style={btnStyle}
              aria-disabled={busy}
              aria-expanded={paying}
              onClick={() => setPaying((v) => !v)}
            >
              Mark paid
            </button>
          )}
          {cancellable && (
            <button
              type="button"
              className={btn}
              style={{ ...btnStyle, color: "var(--status-failed-text)" }}
              aria-disabled={busy}
              onClick={() => void cancel()}
            >
              Cancel plan
            </button>
          )}
        </div>
      )}

      {open && paying && (
        <form onSubmit={markPaid} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <div className="space-y-1">
            <label
              htmlFor={methodId}
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Paid by
            </label>
            <select
              id={methodId}
              className={field}
              value={method}
              onChange={(e) => setMethod(e.target.value as ManualMethod)}
            >
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label
              htmlFor={refId}
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              Reference
            </label>
            <input
              id={refId}
              className={field}
              value={reference}
              maxLength={80}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <button type="submit" className={btn} style={btnStyle} aria-disabled={busy}>
            Record {formatMinor(plan.amountMinor, plan.currency)} for period {plan.periodsPaid + 1}
          </button>
        </form>
      )}

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-[var(--text-primary)]">Payments</h4>
        {!detail ? (
          <p className="text-sm text-[var(--text-secondary)]">Loading…</p>
        ) : detail.payments.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {detail.payments.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="text-[var(--text-primary)]">
                  Period {p.period} · {formatMinor(p.amountMinor, p.currency)} · {p.method}
                  {p.bankReference ? ` · ref ${p.bankReference}` : ""}
                  <span className="block text-xs text-[var(--text-secondary)]">
                    {p.paidAt ? day(p.paidAt) : day(p.createdAt)} · {p.paystackReference}
                  </span>
                </span>
                <StatusPill tone={PAYMENT_TONE[p.status] || "neutral"} label={p.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-[var(--text-primary)]">What happened</h4>
        {detail && detail.events.length > 0 && (
          <ol className="space-y-1 text-sm">
            {detail.events.map((e) => (
              <li key={`${e.at}-${e.text}`} className="flex gap-3">
                <span className="w-24 shrink-0 tabular-nums text-[var(--text-secondary)]">
                  {day(e.at)}
                </span>
                <span className="text-[var(--text-primary)]">{e.text}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
