import { useCallback, useEffect, useRef, useState } from "react";
import { FaTools } from "react-icons/fa";
import { TabHeader } from "@/components/ui/TabHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { listPlans, type BillingState, type PlanRow } from "@/services/api/maintenanceAdmin";
import { ErrorBanner, RefreshControl } from "../shared/controls";
import { StatusPill } from "../shared/StatusPill";
import PlanDetailPanel from "./PlanDetailPanel";
import { nextLine, payingBy, price, statusOf } from "./planLabels";

const PAUSED: Record<Exclude<BillingState, "on">, string> = {
  off: "Billing is paused (MAINTENANCE_BILLING=off): no charges, invoices, reminders or stops run, and clients can't start or pay plans.",
  invalid:
    'MAINTENANCE_BILLING has a value other than "on" or "off", so billing is paused. Fix it in the app settings.',
};

/**
 * Admin → Maintenance: every client's maintenance plan, overdue first, with
 * its payments, what happened, and the owner's actions.
 */
export default function MaintenanceTab({ theme }: { theme: "light" | "dark" }) {
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [billing, setBilling] = useState<BillingState>("on");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // What the last action did, kept here: a cancelled plan moves to Ended and
  // its panel mounts again there.
  const [notice, setNotice] = useState<{ planId: string; text: string } | null>(null);

  const focusAfterLoad = useRef<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listPlans();
      setRows(data.rows);
      setBilling(data.billing);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      // The list didn't change, so a later reload must not move focus.
      focusAfterLoad.current = null;
      setError(err instanceof Error ? err.message : "Couldn't load the plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // After an action the list reloads; focus goes back to the plan's toggle,
  // which may now sit under Ended plans.
  const done = async (planId: string, text: string) => {
    setNotice({ planId, text });
    focusAfterLoad.current = planId;
    await load();
  };
  useEffect(() => {
    if (!focusAfterLoad.current) return;
    document.getElementById(`plan-toggle-${focusAfterLoad.current}`)?.focus();
    focusAfterLoad.current = null;
  }, [rows]);

  const current = (rows || []).filter(
    (r) => r.current && ["scheduled", "active", "overdue"].includes(r.plan.status),
  );
  const ended = (rows || []).filter((r) => !current.includes(r));

  const renderRow = (r: PlanRow) => {
    const status = statusOf(r);
    const panelId = `plan-${r.plan.id}`;
    const isOpen = openId === r.plan.id;
    const headingId = `plan-name-${r.plan.id}`;
    return (
      <li
        key={r.plan.id}
        className="space-y-3 rounded-xl border p-4 border-[var(--border-subtle)] bg-[var(--bg-secondary)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 id={headingId} className="font-semibold text-[var(--text-primary)]">
              {r.clientName}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {r.quoteNumber} · {r.title}
            </p>
            <p className="text-sm text-[var(--text-primary)]">
              {r.plan.name}, {price(r.plan)} · {payingBy(r.plan)}
            </p>
            <p className="text-sm text-[var(--text-secondary)]">{nextLine(r)}</p>
          </div>
          <div className="flex w-full flex-row-reverse items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
            <StatusPill tone={status.tone} label={status.label} />
            <button
              id={`plan-toggle-${r.plan.id}`}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              aria-label={`${isOpen ? "Hide details" : "Details"} for ${r.clientName}, ${r.plan.name}`}
              onClick={() => {
                setOpenId(isOpen ? null : r.plan.id);
                setNotice(null);
              }}
              className="inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-semibold transition hover:bg-[var(--accent-teal-subtle)]"
              style={{ borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
            >
              {isOpen ? "Hide details" : "Details"}
            </button>
          </div>
        </div>
        {isOpen && (
          <PlanDetailPanel
            row={r}
            id={panelId}
            labelledBy={headingId}
            notice={notice && notice.planId === r.plan.id ? notice.text : null}
            onDone={(text) => void done(r.plan.id, text)}
            onStale={() => void load()}
          />
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <TabHeader
        theme={theme}
        title="Maintenance"
        subtitle="Client maintenance plans: status, next payment and history."
        customAction={
          <RefreshControl updatedAt={updatedAt} loading={loading} onRefresh={() => void load()} />
        }
      />
      {billing !== "on" && (
        <p
          role="status"
          className="rounded-xl border p-4 text-sm font-semibold"
          style={{
            background: "var(--status-pending-bg)",
            color: "var(--status-pending-text)",
            borderColor: "var(--status-pending-border)",
          }}
        >
          {PAUSED[billing]}
        </p>
      )}
      <p data-testid="plans-announcer" role="status" className="sr-only">
        {notice ? notice.text : ""}
      </p>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {rows === null ? (
        loading ? (
          <p className="text-sm text-[var(--text-secondary)]">Loading plans…</p>
        ) : null
      ) : rows.length === 0 ? (
        <EmptyState
          theme={theme}
          icon={FaTools}
          message="No maintenance plans yet. Clients choose one from the offer email after launch."
        />
      ) : (
        <>
          <section className="space-y-3" aria-labelledby="plans-current">
            <h2 id="plans-current" className="text-lg font-semibold text-[var(--text-primary)]">
              Current plans ({current.length})
            </h2>
            {current.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No current plans.</p>
            ) : (
              <ul className="space-y-3">{current.map(renderRow)}</ul>
            )}
          </section>
          {ended.length > 0 && (
            <section className="space-y-3" aria-labelledby="plans-ended">
              <h2 id="plans-ended" className="text-lg font-semibold text-[var(--text-primary)]">
                Ended plans ({ended.length})
              </h2>
              <ul className="space-y-3">{ended.map(renderRow)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
