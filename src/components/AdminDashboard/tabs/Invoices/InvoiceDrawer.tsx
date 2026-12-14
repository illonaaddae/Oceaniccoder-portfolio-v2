import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  LuCalendar,
  LuCalendarClock,
  LuCircleCheck,
  LuFileText,
  LuKeyRound,
  LuLayers,
  LuListChecks,
  LuMail,
  LuStickyNote,
  LuTriangleAlert,
  LuTruck,
  LuUser,
  LuX,
} from "react-icons/lu";
import { formatDate } from "@/utils/quoteMath";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DrawerSection } from "../../shell/DetailDrawer";
import { formatMoney } from "../shared/money";
import { parseItems, type InvoiceRow, type InvoiceStatus } from "./invoiceView";

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  due: "Due",
  overdue: "Overdue",
  paid: "Paid",
};

/** The status dot's colour (clientWork.css .cw-status). */
export const STATUS_TONE: Record<InvoiceStatus, string | undefined> = {
  draft: undefined,
  due: "warn",
  overdue: "danger",
  paid: "ok",
};

/** "Q-2026-0001 · Deposit" for a quote stage, "One-off · 2 items" otherwise. */
export function forLabel(row: InvoiceRow): string {
  if (row.kind === "quote") return `${row.stage.quoteNumber} · ${row.stage.label}`;
  const n = parseItems(row.invoice.items).length;
  return `One-off · ${n} ${n === 1 ? "item" : "items"}`;
}

/**
 * Methods an admin can record when marking an invoice paid by hand. Apple Pay
 * is deliberately absent: it can only arrive through Paystack, which records
 * it server-side from the charge channel.
 */
export type ManualPaymentMethod = "bank" | "momo" | "card";
const MANUAL_PAYMENT_METHODS: { value: ManualPaymentMethod; label: string }[] = [
  { value: "bank", label: "Bank transfer" },
  { value: "momo", label: "Mobile Money" },
  { value: "card", label: "Card" },
];

/** What is already recorded against the invoice, read when Mark as paid opens. */
export interface PayCheck {
  paid: number;
  balance: number;
}

/** An alert in the drawer, with a button to put it away. */
export function DrawerAlert({
  children,
  onDismiss,
}: {
  children: ReactNode;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A long drawer can be scrolled past where the alert appears: bring it into view.
  useLayoutEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <div ref={ref} className="cw-alert" role="alert">
      <LuTriangleAlert className="cw-alert-icon" aria-hidden="true" />
      <p>{children}</p>
      <button type="button" className="cw-alert-x" aria-label="Dismiss" onClick={onDismiss}>
        <LuX aria-hidden="true" />
      </button>
    </div>
  );
}

/** A date, or a dash to see and words to hear. */
function DateOr({ iso, none = "not set" }: { iso?: string | null; none?: string }) {
  const text = formatDate(iso);
  if (text) return <>{text}</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{none}</span>
    </>
  );
}

function Facts({ facts }: { facts: { icon: typeof LuUser; label: string; value: ReactNode }[] }) {
  return (
    <dl className="cw-facts">
      {facts.map((f) => {
        const Icon = f.icon;
        return (
          <div key={f.label} className="cw-fact">
            <dt>
              <Icon aria-hidden="true" /> {f.label}
            </dt>
            <dd>{f.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The amount, the status and what is due, at the top of the drawer. */
export function InvoiceSummary({
  row,
  focusRef,
}: {
  row: InvoiceRow;
  /** Takes focus when an action removed the button that had it. */

  focusRef?: RefObject<HTMLDivElement | null>;
}) {
  const paidOn = row.paidAt ? formatDate(row.paidAt) : "";
  return (
    <div className="il-sum" ref={focusRef} tabIndex={-1}>
      <p className="il-sum-amount">{formatMoney(row.amount, row.currency)}</p>
      <p className="il-sum-line">
        <span className="cw-status" data-tone={STATUS_TONE[row.status]}>
          {INVOICE_STATUS_LABEL[row.status]}
        </span>
        {row.archived && <span className="cw-status">Archived</span>}
        <span className="cw-meta">
          {row.status === "paid" ? (
            paidOn ? (
              `Paid ${paidOn}`
            ) : (
              "Paid in full"
            )
          ) : row.dueAt ? (
            <>
              {row.status === "overdue" ? "Was due " : "Due "}
              <DateOr iso={row.dueAt} />
            </>
          ) : (
            "No due date"
          )}
        </span>
      </p>
      {row.archived && row.kind === "oneoff" && row.status !== "paid" && (
        <p className="cw-meta">Restore it to mark it paid.</p>
      )}
    </div>
  );
}

/** Line items, totals and facts for a one-off invoice; stage facts for a quote stage. */
export function InvoiceBody({ row }: { row: InvoiceRow }) {
  if (row.kind === "quote") {
    const s = row.stage;
    return (
      <>
        <p className="il-managed">
          <LuLayers aria-hidden="true" />
          Managed from its quote. Payments, reminders and receipts for this stage happen there.
        </p>
        <div aria-label={`Details for ${row.number}`} role="group">
          <Facts
            facts={[
              { icon: LuFileText, label: "Quote", value: `${s.quoteNumber} · ${s.title}` },
              { icon: LuLayers, label: "Stage", value: `${s.label} (${s.percent}%)` },
              { icon: LuUser, label: "Client", value: s.clientName },
              { icon: LuCalendar, label: "Issued", value: <DateOr iso={s.issuedAt} /> },
              { icon: LuCalendarClock, label: "Due by", value: <DateOr iso={s.dueBy} /> },
              {
                icon: LuCircleCheck,
                label: "Paid",
                value: <DateOr iso={s.paidAt} none="not yet" />,
              },
            ]}
          />
        </div>
      </>
    );
  }

  const inv = row.invoice;
  const items = parseItems(inv.items);
  // Sometimes free text ("2 weeks") rather than a date.
  const delivery = formatDate(inv.estimatedDelivery) || inv.estimatedDelivery || "";
  return (
    <>
      <div aria-label={`Details for ${row.number}`} role="group">
        <Facts
          facts={[
            { icon: LuUser, label: "Client", value: inv.clientName },
            {
              icon: LuMail,
              label: "Email",
              value: inv.clientEmail ? (
                <a className="il-link" href={`mailto:${inv.clientEmail}`}>
                  {inv.clientEmail}
                </a>
              ) : (
                <DateOr iso={null} none="not given" />
              ),
            },
            { icon: LuCalendar, label: "Issued", value: <DateOr iso={row.issuedAt} /> },
            { icon: LuCalendarClock, label: "Due", value: <DateOr iso={inv.dueDate} /> },
            ...(delivery ? [{ icon: LuTruck, label: "Estimated delivery", value: delivery }] : []),
          ]}
        />
      </div>

      <DrawerSection icon={LuListChecks} title="Line items">
        {items.length > 0 ? (
          <div className="il-items">
            <table className="dash-table il-table" data-compact="">
              <caption className="sr-only">Line items for {row.number}</caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col" className="il-r il-wide">
                    Qty
                  </th>
                  <th scope="col" className="il-r il-wide">
                    Unit price
                  </th>
                  <th scope="col" className="il-r">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  // Items have no id; position is their identity in a saved invoice.
                  // eslint-disable-next-line react/no-array-index-key
                  <tr key={i}>
                    <td>
                      {item.description}
                      {/* Narrow screens drop the Qty and Unit price columns for this line. */}
                      <span className="il-item-meta">
                        {item.quantity} × {formatMoney(item.unitPrice, inv.currency)}
                      </span>
                    </td>
                    <td className="il-r il-wide">{item.quantity}</td>
                    <td className="il-r il-wide">{formatMoney(item.unitPrice, inv.currency)}</td>
                    <td className="il-r">
                      {formatMoney(
                        (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
                        inv.currency,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="cw-meta">No line items recorded.</p>
        )}
        <dl className="il-totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{formatMoney(inv.subtotal, inv.currency)}</dd>
          </div>
          <div>
            <dt>Tax</dt>
            <dd>{formatMoney(inv.tax, inv.currency)}</dd>
          </div>
          <div className="il-total">
            <dt>Total</dt>
            <dd>{formatMoney(inv.total, inv.currency)}</dd>
          </div>
        </dl>
      </DrawerSection>

      {inv.notes && (
        <DrawerSection icon={LuStickyNote} title="Notes">
          <p className="cw-note">{inv.notes}</p>
        </DrawerSection>
      )}
    </>
  );
}

/** Reset access: who can open the pay link. */
export function AccessSection({
  email,
  busy,
  onReset,
}: {
  email: string;
  busy: boolean;
  onReset: () => void;
}) {
  return (
    <DrawerSection icon={LuKeyRound} title="Access">
      <p className="cw-meta il-access-text">
        The pay link opens after a code sent to {email || "the client's email address"}. Reset
        access signs every browser out of this invoice; the link stays the same.
      </p>
      <button
        type="button"
        className="rd-btn rd-btn-secondary cw-btn il-access-btn"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) onReset();
        }}
      >
        <LuKeyRound aria-hidden="true" /> Reset access
      </button>
    </DrawerSection>
  );
}

/**
 * Mark as paid, opened inside the drawer: what will be recorded, how it was
 * paid, then confirm. Only the balance is recorded, so a part payment that
 * came through the pay page isn't counted twice.
 */
export function MarkPaidForm({
  id,
  row,
  check,
  theme,
  saving,
  onSubmit,
  onCancel,
}: {
  id?: string;
  row: InvoiceRow & { kind: "oneoff" };
  check: PayCheck;
  theme: "light" | "dark";
  saving: boolean;
  onSubmit: (method: ManualPaymentMethod) => void;
  onCancel: () => void;
}) {
  const [method, setMethod] = useState<ManualPaymentMethod>("bank");
  const titleId = useId();
  const methodId = useId();
  const ref = useRef<HTMLFormElement>(null);
  const inv = row.invoice;
  const money = (n: number) => formatMoney(n, inv.currency);
  const recording =
    check.balance <= 0
      ? `${money(check.paid)} is already recorded, so no new payment is added.`
      : check.paid > 0
        ? `Records the balance of ${money(check.balance)} (${money(check.paid)} is already recorded).`
        : `Records a payment of ${money(check.balance)}.`;

  // Bring the form into view and put focus on it, so it is heard and seen.
  useLayoutEffect(() => {
    const form = ref.current;
    form?.scrollIntoView?.({ block: "nearest" });
    form?.focus();
  }, []);

  return (
    <form
      ref={ref}
      id={id}
      className="il-pay"
      aria-busy={saving || undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) onSubmit(method);
      }}
    >
      <h3 id={titleId} className="il-pay-title">
        Mark {inv.invoiceNumber} as paid
      </h3>
      <p className="il-pay-text">
        {recording} The invoice status is updated and a payment confirmation email goes to{" "}
        {inv.clientEmail}.
      </p>
      {check.balance > 0 && (
        <div className="il-pay-field">
          <span id={methodId} className="il-label">
            How was this paid?
          </span>
          <CustomSelect
            value={method}
            onChange={(v) => setMethod(v as ManualPaymentMethod)}
            options={MANUAL_PAYMENT_METHODS}
            theme={theme}
            labelId={methodId}
          />
        </div>
      )}
      <div className="il-pay-actions">
        {/* aria-disabled, not disabled: disabling the focused button would
            drop focus to <body> while it saves. */}
        <button
          type="submit"
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={saving || undefined}
        >
          <LuCircleCheck aria-hidden="true" /> {saving ? "Saving…" : "Mark as paid"}
        </button>
        <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
