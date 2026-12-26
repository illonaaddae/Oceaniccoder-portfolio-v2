import { useEffect, useState } from "react";
import { SITE_URL } from "../seo";
import { Sheet } from "./Sheet";

/** What Share hands out: always the plain page URL, never a tracked one. */
export const LINKS_URL = `${SITE_URL}/links`;

/** Quiet zone the QR spec asks for around the code, in modules. */
const QUIET = 4;

/**
 * The QR code for LINKS_URL as one SVG path: dark modules on a light tile in
 * both themes, because some scanners can't read an inverted code. The tile
 * takes the light theme's tokens through its own data-mode="light". The
 * encoder (qrcode-generator, pinned) loads only when the sheet opens, so the
 * page itself doesn't carry it, and nothing is fetched from a QR service.
 */
function QrCode() {
  const [qr, setQr] = useState<{ size: number; d: string } | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    import("qrcode-generator")
      .then(({ default: qrcode }) => {
        const code = qrcode(0, "M");
        code.addData(LINKS_URL, "Byte");
        code.make();
        const n = code.getModuleCount();
        let d = "";
        for (let row = 0; row < n; row++)
          for (let col = 0; col < n; col++)
            if (code.isDark(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
        if (alive) setQr({ size: n + QUIET * 2, d });
      })
      // The encoder's chunk didn't load (offline): the link and Copy still work.
      .catch(() => alive && setQr("failed"));
    return () => {
      alive = false;
    };
  }, []);

  if (qr === "failed") return null;
  return (
    <div className="rd lk-qr-tile" data-niche="code" data-mode="light">
      {qr ? (
        <QrSvg size={qr.size} d={qr.d} />
      ) : (
        <span className="lk-qr lk-qr-loading" aria-hidden="true" />
      )}
    </div>
  );
}

function QrSvg({ size, d }: { size: number; d: string }) {
  return (
    <svg
      className="lk-qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="QR code for oceaniccoder.dev/links"
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} className="lk-qr-bg" />
      <path d={d} className="lk-qr-ink" />
    </svg>
  );
}

export function ShareSheet({
  opener,
  onClose,
  onToast,
}: {
  opener: HTMLElement | null;
  onClose: () => void;
  /** Shows the copy result as the page's toast; the sheet reads it out itself. */
  onToast: (text: string) => void;
}) {
  // The copy result for screen readers. The toast sits outside this modal
  // sheet, where a screen reader may not hear it, so the sheet carries its own
  // polite status and the page keeps that toast silent. The key remounts the
  // line, so a second copy is read again.
  const [said, setSaid] = useState<{ text: string; key: number } | null>(null);
  const report = (text: string) => {
    setSaid({ text, key: Date.now() });
    onToast(text);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(LINKS_URL);
      report("Link copied");
    } catch {
      report("Couldn't copy. Select the link and copy it.");
    }
  };

  return (
    <Sheet
      title="Share my links"
      line="Scan, or copy the link"
      opener={opener}
      closeLabel="Done"
      onClose={onClose}
    >
      <QrCode />
      <div className="lk-urlbox">
        <span className="lk-url">oceaniccoder.dev/links</span>
        <button type="button" className="rd-btn rd-btn-primary lk-copy" onClick={copy}>
          Copy
        </button>
      </div>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {said && <p key={said.key}>{said.text}</p>}
      </div>
    </Sheet>
  );
}
