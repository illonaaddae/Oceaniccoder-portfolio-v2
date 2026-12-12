import { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { LuArrowLeft, LuRotateCcw } from "react-icons/lu";
import { PaidBill } from "@/components/Quote/PaidPage";
import { PaidMoment, type MomentKind } from "./PaidMoment";
import type { ClientQuote } from "@/types/quote";
import { RdModeContext } from "../shared";

/*
 * Design preview of the paid page's states, with sample data. Nothing is
 * charged or saved. Pick a state in the bar at the bottom; Replay runs the
 * motion again.
 */

const REF = "Q-2026-0001-INV-1-8KX2QD";

const stage = (
  id: string,
  label: string,
  percent: number,
  index: number,
  amountMinor: number,
  paid: boolean,
) => ({
  id,
  label,
  percent,
  index,
  amountMinor,
  state: paid ? ("paid" as const) : ("later" as const),
  dueAt: null,
  dueBy: null,
  overdue: false,
  invoiceNumber: `Q-2026-0001-INV-${index + 1}`,
  paidAt: paid ? new Date().toISOString() : null,
  receiptPath: paid ? "/receipt/sample" : null,
  note: "",
});

const SAMPLE: ClientQuote = {
  quoteNumber: "Q-2026-0001",
  revision: 1,
  status: "accepted",
  currency: "GHS",
  title: "Online store",
  overview: "",
  scope: "",
  timeline: "",
  notes: "",
  terms: "",
  clientName: "Kofi Mensah",
  clientCompany: "Sample Ltd",
  clientEmail: "kofi@example.com",
  items: [],
  highlights: [],
  discountLabel: "",
  runningCosts: [],
  exclusions: "",
  assumptions: "",
  nextSteps: "",
  optionalTitle: "",
  optionalItems: [],
  optionalTotalMinor: 0,
  subtotalMinor: 1000000,
  discountMinor: 0,
  totalMinor: 1000000,
  issuedAt: null,
  validUntil: null,
  acceptedName: "Kofi Mensah",
  respondedAt: null,
  stages: [
    stage("deposit", "Deposit", 60, 0, 600000, true),
    stage("balance", "Balance", 40, 1, 400000, false),
  ],
  summary: { paidMinor: 600000, balanceMinor: 400000, complete: false },
  contact: { email: "hello@oceaniccoder.dev", whatsapp: "" },
};

type State = "paid" | MomentKind;
const STATES: Array<{ id: State; label: string }> = [
  { id: "paid", label: "Paid" },
  { id: "waiting", label: "Confirming" },
  { id: "slow", label: "Still waiting" },
  { id: "failed", label: "Failed" },
  { id: "duplicate", label: "Paid twice" },
  { id: "missing", label: "No payment found" },
];
// "Paid" on a browser that can't open the quote gets the short slip.
const PAID_SLIP = "paid-slip";

export default function PaidPreview() {
  const [params] = useSearchParams();
  const raw = params.get("state") ?? "paid";
  const [run, setRun] = useState(0);

  const back = (
    <Link className="rd-btn rd-btn-secondary" to="/new/paid-preview">
      <LuArrowLeft aria-hidden="true" /> Back to your quote
    </Link>
  );
  const bar = <PreviewBar current={raw} onReplay={() => setRun((n) => n + 1)} />;

  if (raw === "paid")
    return (
      <PaidBill
        key={run}
        quote={SAMPLE}
        stageId="deposit"
        celebrate
        actions={
          <>
            <div className="pay-done-actions">
              <Link className="rd-btn rd-btn-primary" to="/new/paid-preview">
                View receipt
              </Link>
              {back}
            </div>
            {bar}
          </>
        }
      />
    );

  const kind: MomentKind = raw === PAID_SLIP ? "paid" : (raw as MomentKind);
  const copy: Record<MomentKind, { title: string; lede?: string; actions?: boolean }> = {
    waiting: {
      title: "Confirming your payment…",
      lede: "This usually takes a few seconds. For Mobile Money, approve the prompt on your phone. Keep this page open.",
    },
    slow: {
      title: "Still waiting for Paystack",
      lede: "If you approved the payment, you don't need to do anything. We'll email your receipt as soon as Paystack confirms it.",
      actions: true,
    },
    failed: {
      title: "The payment didn't go through",
      lede: "Nothing was recorded against your quote. You can try again from your quote page.",
      actions: true,
    },
    duplicate: {
      title: "This stage was already paid",
      lede: "We've flagged the extra payment and will refund it. No action needed.",
      actions: true,
    },
    paid: {
      title: "Payment received. Thank you!",
      lede: "We've emailed your receipt. You'll hear from us shortly about next steps.",
    },
    missing: {
      title: "We couldn't find that payment.",
      lede: "This link has no payment reference, so there's nothing to look up. If you've paid, your receipt will be in your email. If not, you can pay from your quote page.",
      actions: true,
    },
  };
  const c = copy[kind] ?? copy.waiting;

  return (
    <PaidMoment
      key={`${raw}-${run}`}
      kind={copy[kind] ? kind : "waiting"}
      title={c.title}
      lede={c.lede}
      reference={kind === "missing" ? undefined : REF}
    >
      {kind === "paid" ? (
        <div className="pay-done-actions">
          <Link className="rd-btn rd-btn-primary" to="/new/paid-preview">
            Open your quote
          </Link>
        </div>
      ) : (
        c.actions && <div className="pay-done-actions">{back}</div>
      )}
      {bar}
    </PaidMoment>
  );
}

function PreviewBar({ current, onReplay }: { current: string; onReplay: () => void }) {
  const items = [
    ...STATES.slice(0, 1),
    { id: PAID_SLIP, label: "Paid, other browser" },
    ...STATES.slice(1),
  ];
  // Rendered outside the page so no animated parent traps it; it takes the
  // page's theme, and the page gets room at the bottom so nothing hides behind it.
  const mode = useContext(RdModeContext);
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".qt-shell");
    if (!page) return;
    const before = page.style.paddingBottom;
    page.style.paddingBottom = "150px";
    return () => {
      page.style.paddingBottom = before;
    };
  });
  return createPortal(
    <div className="rd code pay" data-niche="code" data-mode={mode}>
      <nav className="pv-bar" aria-label="Preview states">
        <p className="pv-note mono">Design preview · sample data</p>
        <div className="pv-pills">
          {items.map((s) => (
            <Link
              key={s.id}
              to={`/new/paid-preview?state=${s.id}`}
              className={
                s.id === current
                  ? "rd-btn rd-btn-primary pv-pill"
                  : "rd-btn rd-btn-secondary pv-pill"
              }
              aria-current={s.id === current ? "page" : undefined}
            >
              {s.label}
            </Link>
          ))}
          <button type="button" className="rd-btn rd-btn-secondary pv-pill" onClick={onReplay}>
            <LuRotateCcw aria-hidden="true" /> Replay
          </button>
        </div>
      </nav>
    </div>,
    document.body,
  );
}
