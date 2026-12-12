import { useEffect, useRef, useState, type PointerEvent } from "react";
import { LuCheck, LuCircleCheck, LuCopy, LuLandmark } from "react-icons/lu";
import { MOMO_NETWORKS, type MomoNetwork } from "@/components/Payment/MomoNetworkPicker";

/*
 * Parts shared by the pay page design preview (/new/pay-preview) and the
 * live quote checkout (/q/:token/pay/:stageId), so the two can't drift.
 */

export type BillMethod = "card" | "momo" | "bank" | "apple_pay";
export type CardStatus = "busy" | "checking" | "paid";

/*
 * The networks' own logos, from their official sources: MTN's from mtn.com.gh,
 * Telecel's and AT's from their App Store icons (Telecel Play, AT Mobile App).
 * AirtelTigo has traded as AT since June 2023, so its wallet is AT Money.
 */
export const NET_BRAND: Record<MomoNetwork, { logo: string; name: string }> = {
  mtn: { logo: "/images/pay/mtn.svg", name: "MTN MoMo" },
  telecel: { logo: "/images/pay/telecel.webp", name: "Telecel Cash" },
  airteltigo: { logo: "/images/pay/at.webp", name: "AT Money" },
};

/** True when the visitor asks for less motion (false where matchMedia is missing). */
const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The card tilts a little towards the pointer; off for touch and reduced motion. */
function useTilt() {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    if (reducedMotion()) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };
  return { ref, onPointerMove: onMove, onPointerLeave: onLeave };
}

/**
 * The OceanicCoder card carrying the client's bill. Its face follows the
 * chosen method: the amount due for a card, the network for Mobile Money,
 * the reference for a bank transfer, and "Paid" once it's done.
 */
export function BillCard({
  method,
  network,
  status,
  amount,
  holder,
  quoteNumber,
  invoiceNumber,
  stageLabel,
  docLabel = "Quote",
}: {
  method: BillMethod;
  network: MomoNetwork | null;
  status?: CardStatus;
  /** Already formatted, e.g. "GHS 6,000.00". */
  amount: string;
  holder: string;
  quoteNumber: string;
  invoiceNumber: string;
  stageLabel: string;
  /** What `quoteNumber` is called on the card face: "Invoice" on the invoice pay page. */
  docLabel?: string;
}) {
  const tilt = useTilt();
  const net = MOMO_NETWORKS.find((n) => n.id === network);
  // Apple Pay wears the card face: it is a card payment underneath.
  const look = method === "apple_pay" ? "card" : method;
  const face =
    status === "paid"
      ? {
          label: `Paid · ${stageLabel}`,
          left: ["Paid by", holder],
          right: ["Reference", invoiceNumber],
        }
      : look === "card"
        ? {
            label: method === "apple_pay" ? "Amount due · Apple Pay" : "Amount due",
            left: ["Card holder", holder],
            right: [docLabel, quoteNumber],
          }
        : look === "momo"
          ? {
              label: net ? `Mobile Money · ${NET_BRAND[net.id].name}` : "Mobile Money",
              left: ["Paying", holder],
              right: ["Next", net ? "Approve on your phone" : "Choose your network"],
            }
          : {
              label: "Bank transfer",
              left: ["From", holder],
              right: ["Reference", invoiceNumber],
            };

  return (
    <div className="pay-card-stage">
      <div
        ref={tilt.ref}
        className="pay-card"
        data-method={look}
        data-status={status}
        onPointerMove={tilt.onPointerMove}
        onPointerLeave={tilt.onPointerLeave}
        role="img"
        aria-label={`${face.label}: ${amount}, ${face.left[1]}, ${face.right[0]} ${face.right[1]}`}
      >
        <div className="pay-card-top">
          <span className="pay-card-brand" aria-hidden="true">
            <span className="pay-card-mark" />
            oceaniccoder
          </span>
          {status === "paid" ? (
            <LuCircleCheck className="pay-card-glyph pay-card-ok" aria-hidden="true" />
          ) : look === "momo" && net ? (
            <img
              className="pay-card-net"
              src={NET_BRAND[net.id].logo}
              alt=""
              width={40}
              height={40}
              aria-hidden="true"
            />
          ) : look === "bank" ? (
            <LuLandmark className="pay-card-glyph" aria-hidden="true" />
          ) : (
            <svg className="pay-card-glyph" viewBox="0 0 24 24" aria-hidden="true">
              {/* Contactless waves, drawn here so no card network's logo is implied. */}
              <path d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17" />
            </svg>
          )}
        </div>
        <div className="pay-card-mid" aria-hidden="true">
          <span className="pay-card-label">{face.label}</span>
          <span className="pay-card-amount">{amount}</span>
        </div>
        <div className="pay-card-foot" aria-hidden="true">
          <span>
            <span className="pay-card-label">{face.left[0]}</span>
            <span className="pay-card-val">{face.left[1]}</span>
          </span>
          <span className="pay-card-end">
            <span className="pay-card-label">{face.right[0]}</span>
            <span className="pay-card-val">{face.right[1]}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** A bank detail with a Copy button that says "Copied" for a moment. */
export function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className="pay-bank-row">
      <dt>{label}</dt>
      <dd>
        <span className="mono">{value}</span>
        <button
          type="button"
          className="pay-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(value).catch(() => {});
            setCopied(true);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1600);
          }}
          aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
        >
          {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
          <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
        </button>
      </dd>
    </div>
  );
}

/** Counts up to a number once `run` turns on; jumps straight there with reduced motion. */
export function useCountUp(target: number, run: boolean, from = 0) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (!run) {
      setValue(from);
      return;
    }
    if (reducedMotion()) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setValue(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, run, from]);
  return value;
}

/** Matches the pay-print animation in pay.css. */
const PRINT_MS = 2500;

/** True once the receipt has finished printing (straight away under reduced motion). */
export function usePrinted(paid: boolean) {
  const [printed, setPrinted] = useState(false);
  useEffect(() => {
    if (!paid) {
      setPrinted(false);
      return;
    }
    if (reducedMotion()) {
      setPrinted(true);
      return;
    }
    const t = window.setTimeout(() => setPrinted(true), PRINT_MS);
    return () => window.clearTimeout(t);
  }, [paid]);
  return printed;
}
