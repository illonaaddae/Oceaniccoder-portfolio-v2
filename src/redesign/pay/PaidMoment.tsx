import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import QuoteShell from "@/components/Quote/QuoteShell";
import { formatDate } from "@/utils/quoteMath";
import "./paid.css";

/*
 * The paid page's other moments (waiting for Paystack, failed, paid on a
 * browser that can't show the quote, no reference). The same till printer
 * that prints the paid bill stays on the page for each of them: it waits with
 * its light pulsing, prints a void or refund slip, prints a short paid slip,
 * or, with no reference, sits dark over a blank slip a lens is searching. The message is on the left; the printer and slip are decoration.
 */

export type MomentKind = "waiting" | "slow" | "failed" | "duplicate" | "paid" | "missing";

const PRINTS: ReadonlySet<MomentKind> = new Set(["failed", "duplicate", "paid"]);
const STAMP: Partial<Record<MomentKind, string>> = {
  failed: "Void",
  duplicate: "Refund",
  paid: "Paid",
};

export function PaidMoment({
  kind,
  title,
  lede,
  reference,
  children,
}: {
  kind: MomentKind;
  title: string;
  lede?: string;
  reference?: string;
  children?: ReactNode;
}) {
  return (
    <QuoteShell title="Payment">
      <div className="pm" data-kind={kind}>
        <div className="pm-copy">
          {/* Polite live region: the heading changes as Paystack answers. */}
          <div className="pay-intro" aria-live="polite" aria-busy={kind === "waiting" || undefined}>
            {reference && <p className="mono muted pay-kicker pm-ref">Reference {reference}</p>}
            <h1 className="pay-h1">{title}</h1>
            {lede && <p className="pay-lede">{lede}</p>}
          </div>
          {children}
        </div>
        <Till kind={kind} reference={reference} />
      </div>
    </QuoteShell>
  );
}

function Till({ kind, reference }: { kind: MomentKind; reference?: string }) {
  const prints = PRINTS.has(kind);
  const stamp = STAMP[kind];
  return (
    <div className="pm-till" aria-hidden="true">
      <div className="pay-bill pm-bill" data-print={prints || undefined}>
        <TillPrinter />
        {kind !== "missing" && (
          <div className="pay-feed">
            <div className="pay-paper pm-slip">
              {stamp && <span className="pay-stamp">{stamp}</span>}
              <p className="pm-slip-head mono">oceaniccoder</p>
              <SlipBody kind={kind} reference={reference} />
            </div>
          </div>
        )}
        {kind === "paid" && <Burst />}
        {kind === "missing" && <Searching />}
      </div>
      {kind === "missing" && <p className="pm-empty mono">No reference to look up</p>}
    </div>
  );
}

/** No reference: a blank slip under the printer, and a lens searching it. */
function Searching() {
  return (
    <>
      <div className="pay-paper pm-slip pm-blank">
        <p className="pm-slip-head mono">oceaniccoder</p>
        <span className="pm-line" />
        <span className="pm-line" />
        <span className="pm-line" />
        <span className="pm-line" />
      </div>
      <span className="pm-lens">
        <span className="pm-lens-handle" />
        <span className="pm-lens-glass">
          <span className="pm-lens-q">?</span>
        </span>
      </span>
    </>
  );
}

/** The till printer the paid bill prints from. Decoration only. */
export function TillPrinter() {
  return (
    <div className="pay-printer">
      <div className="pay-printer-body">
        <span className="pay-printer-seam" />
        <span className="pay-printer-mark">oceaniccoder</span>
        <span className="pay-printer-led" />
        <span className="pay-printer-key" />
      </div>
    </div>
  );
}

function SlipBody({ kind, reference }: { kind: MomentKind; reference?: string }) {
  const now = new Date().toISOString();
  const rows: Array<[string, ReactNode]> = [];
  if (reference) rows.push(["Ref", reference]);
  let title = "";
  if (kind === "waiting") {
    title = "Waiting for Paystack";
    rows.push(["Waiting", <Elapsed key="t" />]);
  } else if (kind === "slow") {
    title = "Still waiting";
    rows.push(["Waiting", "Over 5 min"]);
  } else if (kind === "failed") {
    title = "Payment attempt";
    rows.push(["Date", formatDate(now)], ["Status", "Not completed"]);
  } else if (kind === "duplicate") {
    title = "Second payment";
    rows.push(["Date", formatDate(now)], ["Status", "To be refunded"]);
  } else if (kind === "paid") {
    title = "Payment received";
    rows.push(["Date", formatDate(now)], ["Receipt", "Emailed to you"]);
  }
  return (
    <>
      <p className="pm-slip-title">{title}</p>
      {kind === "waiting" && (
        <span className="pm-dots">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
      <dl className="pm-rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="mono">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Real time on the page, m:ss. */
function Elapsed() {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.floor((now - start) / 1000);
  return (
    <>
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </>
  );
}

const PIECES = 16;

/**
 * Paper confetti in the site's teals, thrown from the Paid stamp as it lands.
 * Hidden with reduced motion.
 */
export function Burst() {
  return (
    <span className="pm-burst" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => {
        const angle = (i / PIECES) * Math.PI * 2 + (i % 2 ? 0.2 : -0.1);
        const reach = 70 + ((i * 37) % 60);
        return (
          <i
            key={i}
            style={
              {
                "--x": `${Math.round(Math.cos(angle) * reach)}px`,
                "--y": `${Math.round(Math.sin(angle) * reach * 0.8 + 40)}px`,
                "--r": `${(i * 47) % 360}deg`,
                "--d": `${(i % 4) * 40}ms`,
              } as CSSProperties
            }
          />
        );
      })}
    </span>
  );
}
