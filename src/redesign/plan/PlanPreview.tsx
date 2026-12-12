import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import QuoteShell from "@/components/Quote/QuoteShell";
import type { ClientPlan, PlanPage } from "@/services/api/maintenancePlan";
import PlanView from "./PlanView";

/*
 * Design preview of the maintenance plan page (/plan/:quoteId), with sample
 * data in the shape /api/quote-plan returns. ?state= picks a moment:
 * choose (default), starts, due, active, invoice, overdue, cancelled, paused,
 * stopped. The buttons act out the live flow on sample data; nothing is sent.
 */

const PLANS = [
  { id: "basic", name: "Basic care", monthlyMinor: 30000, yearlyMinor: 300000, includes: "" },
  { id: "full", name: "Full care", monthlyMinor: 80000, yearlyMinor: null, includes: "" },
];
const consent = (minor: number, period: string) =>
  `Charge GHS ${(minor / 100).toLocaleString("en-GH", { minimumFractionDigits: 2 })} to this card every ${period} until I cancel.`;

const BASE: PlanPage = {
  quoteNumber: "Q-2026-0001",
  title: "Online store",
  clientName: "Kofi Mensah",
  clientEmail: "kofi@example.com",
  currency: "GHS",
  plans: PLANS,
  freeEndsAt: "2027-01-19",
  startsOn: "2027-01-19",
  plan: null,
  payable: false,
  dueOn: null,
  savedCard: false,
  stopsOn: null,
  chargePending: false,
  switchConsent: null,
  billing: "on",
  consentTexts: {
    basic: { month: consent(30000, "month"), year: consent(300000, "year") },
    full: { month: consent(80000, "month"), year: null },
  },
};

const PLAN: ClientPlan = {
  id: "p1",
  seq: 1,
  planId: "basic",
  name: "Basic care",
  period: "month",
  amountMinor: 30000,
  currency: "GHS",
  method: "card",
  status: "scheduled",
  startsOn: "2027-01-19",
  periodsPaid: 0,
  paidThrough: null,
  consent: null,
  card: null,
  cancelAt: null,
  cancelledAt: null,
  startedAt: null,
  note: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};
const CARD = { brand: "visa", last4: "4242", expMonth: "09", expYear: "2029" };

function sample(state: string | null): PlanPage {
  switch (state) {
    case "starts":
      return { ...BASE, plan: PLAN };
    case "due":
      return { ...BASE, plan: PLAN, payable: true, dueOn: "2027-01-19" };
    case "active":
      return {
        ...BASE,
        plan: {
          ...PLAN,
          status: "active",
          periodsPaid: 1,
          paidThrough: "2027-02-19",
          card: CARD,
        },
        savedCard: true,
      };
    case "invoice":
      return {
        ...BASE,
        plan: {
          ...PLAN,
          method: "invoice",
          status: "active",
          periodsPaid: 1,
          paidThrough: "2027-02-19",
        },
        payable: true,
        dueOn: "2027-02-19",
        switchConsent: consent(30000, "month"),
      };
    case "overdue":
      return {
        ...BASE,
        plan: {
          ...PLAN,
          method: "invoice",
          status: "overdue",
          periodsPaid: 1,
          paidThrough: "2027-02-19",
        },
        payable: true,
        dueOn: "2027-02-19",
        stopsOn: "2027-03-05",
        switchConsent: consent(30000, "month"),
      };
    case "cancelled":
      return {
        ...BASE,
        plan: {
          ...PLAN,
          status: "active",
          periodsPaid: 1,
          paidThrough: "2027-02-19",
          card: CARD,
          cancelAt: "2027-02-19",
        },
        savedCard: true,
      };
    case "paused":
      return { ...BASE, billing: "off" };
    case "stopped":
      return { ...BASE, plan: { ...PLAN, status: "stopped", periodsPaid: 1 } };
    default:
      return BASE;
  }
}

const OPEN = ["scheduled", "active", "overdue"];
const STATES = [
  "choose",
  "starts",
  "due",
  "active",
  "invoice",
  "overdue",
  "cancelled",
  "paused",
  "stopped",
];

export default function PlanPreview() {
  const [params] = useSearchParams();
  const state = params.get("state");
  const farewell = params.get("cancel") === "buddy" ? "buddy" : "slip";
  const [page, setPage] = useState<PlanPage>(() => sample(state));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [payment, setPayment] = useState<{ text: string; ok: boolean } | null>(null);
  const titleRef = useRef<ComponentRef<"h1">>(null);
  const problemRef = useRef<ComponentRef<"p">>(null);
  const timer = useRef(0);

  useEffect(() => {
    setPage(sample(state));
    setNotice(null);
    setPayment(null);
  }, [state]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const later = (fn: () => void) => {
    setBusy(true);
    setNotice(null);
    setPayment(null);
    timer.current = window.setTimeout(() => {
      fn();
      setBusy(false);
      titleRef.current?.focus();
    }, 900);
  };
  const plan = page.plan && OPEN.includes(page.plan.status) ? page.plan : null;

  return (
    <QuoteShell title="Maintenance plan" width="wide">
      <nav className="pl-states" aria-label="Preview states">
        {STATES.map((st) => (
          <Link
            key={st}
            to={`?${new URLSearchParams({ ...(st === "choose" ? {} : { state: st }), cancel: farewell })}`}
            aria-current={(state || "choose") === st ? "page" : undefined}
          >
            {st}
          </Link>
        ))}
      </nav>
      <nav className="pl-states" aria-label="Cancel style">
        {(
          [
            ["slip", "A · the slip"],
            ["buddy", "B · the bot"],
          ] as const
        ).map(([f, label]) => (
          <Link
            key={f}
            to={`?${new URLSearchParams({ ...(state ? { state } : {}), cancel: f })}`}
            aria-current={farewell === f ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <PlanView
        page={page}
        plan={plan}
        admin={false}
        busy={busy}
        checking={false}
        notice={notice}
        payment={payment}
        problem={null}
        titleRef={titleRef}
        problemRef={problemRef}
        onChoose={(c) =>
          later(() => {
            const p = PLANS.find((x) => x.id === c.planId) || PLANS[0];
            const minor = (c.period === "month" ? p.monthlyMinor : p.yearlyMinor) || 0;
            setPage(() => ({
              ...sample("due"),
              plan: {
                ...PLAN,
                planId: p.id,
                name: p.name,
                period: c.period,
                amountMinor: minor,
                method: c.method,
              },
              switchConsent: c.method === "invoice" ? consent(minor, c.period) : null,
            }));
          })
        }
        onPay={() =>
          later(() => {
            // The period is paid; a card payment saves the card.
            setPage((pg) => {
              const p = pg.plan || PLAN;
              const card = p.method === "card" ? CARD : null;
              return {
                ...pg,
                plan: {
                  ...p,
                  status: "active",
                  periodsPaid: p.periodsPaid + 1,
                  paidThrough: p.periodsPaid ? "2027-03-19" : "2027-02-19",
                  card,
                },
                payable: false,
                stopsOn: null,
                savedCard: Boolean(card),
              };
            });
            setPayment({ text: "Payment received. Your plan is active.", ok: true });
          })
        }
        onSwitch={(m) =>
          later(() => {
            // Same plan, other method: invoices drop the saved card; card
            // waits for the next payment on this page to save one.
            setPage((pg) => {
              const p = pg.plan || PLAN;
              return {
                ...pg,
                plan: { ...p, method: m, card: null },
                savedCard: false,
                switchConsent: m === "invoice" ? consent(p.amountMinor, p.period) : null,
              };
            });
            setNotice(
              m === "card"
                ? "Done. Your next payment is made by card on this page, which saves the card."
                : "Done. You'll get an invoice by email before each payment.",
            );
          })
        }
        onCancel={() =>
          later(() =>
            setPage((pg) => {
              const p = pg.plan || PLAN;
              // Paid periods run to the end; an unpaid plan ends now.
              return p.periodsPaid > 0 && p.status !== "overdue"
                ? { ...pg, plan: { ...p, cancelAt: p.paidThrough }, payable: false }
                : { ...pg, plan: { ...p, status: "cancelled" }, payable: false };
            }),
          )
        }
        farewell={farewell}
      />
    </QuoteShell>
  );
}
