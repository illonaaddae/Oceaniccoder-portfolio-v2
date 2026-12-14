/* global HTMLDialogElement */
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { applyPlatformLogoOverrides, getPlatformLogo } from "@/utils/platformLogos";
import { getPlatformLogoOverrides } from "@/services/api/settings";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { logoPlatform } from "../issuers";
import type { Cert } from "../data";
import { useCertsLive } from "../certsLive";
import { useInView } from "../shared";
import { Pager, usePager } from "./Pager";
import "./pager.css";

/** Up to three capital initials, e.g. "Frontend Masters" -> "FM". */
function mark(issuer: string) {
  const caps = issuer
    .split(",")[0]
    .split(/\s+/)
    .filter((w) => /^[A-Z]/.test(w))
    .map((w) => w[0]);
  return caps.slice(0, 3).join("") || issuer[0];
}

/** Logos changed in the dashboard (Settings: platform logos), loaded once. */
let overrides: Promise<void> | null = null;
function useLogoOverrides() {
  const [, setReady] = useState(0);
  useEffect(() => {
    overrides ??= getPlatformLogoOverrides().then(applyPlatformLogoOverrides);
    let alive = true;
    overrides.then(() => alive && setReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, []);
}

/**
 * The platform's logo, from the same map the live About page uses: its own
 * copy first, then the public icon, then the initials if both fail.
 */
function IssuerLogo({ issuer }: { issuer: string }) {
  const info = getPlatformLogo(logoPlatform(issuer));
  const sources = [info.local, info.cdn].filter(Boolean) as string[];
  const [failed, setFailed] = useState(0);
  const src = sources[failed];

  if (!src) return <span className="ct-badge mono">{mark(issuer)}</span>;
  return (
    <span className="ct-badge ct-badge-logo">
      {/* onError is a load fallback, not a user interaction. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <img
        src={src}
        {...mediaImageProps(src, "40px")}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed((n) => n + 1)}
      />
    </span>
  );
}

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const pad = (n: number) => String(n).padStart(2, "0");

/** How many cards sit in the pile, and how many rows each page of the list shows. */
const PILE = 5;
const PER_PAGE = 6;

/** A certificate with no picture yet still gets its own card in the pile. */
function PaperCard({ c }: { c: Cert }) {
  return (
    <>
      <span className="ct-paper-top">
        <IssuerLogo issuer={c.issuer} />
        <span className="ct-paper-type mono">{c.type}</span>
      </span>
      <span className="ct-paper-title">{c.title}</span>
      <span className="ct-paper-meta">
        {c.issuer} · {c.date}
      </span>
    </>
  );
}

/**
 * Certificates, after metic's "Awarded." (Replacements 01): the real
 * certificates in a pile on one side, a list on the other. Hovering a row
 * pulls its certificate to the top of the pile; opening a row keeps it
 * there. The card it replaces slides back one place, so the pile always
 * shows the last few you looked at. The list shows six a page, newest first.
 */
export default function Certificates() {
  useLogoOverrides();
  const certs = useCertsLive();
  const { ref, inView } = useInView<HTMLElement>(0.25);
  const [hover, setHover] = useState<Cert | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Cert | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const base = useId();

  // The pile, bottom to top. When the shown certificate changes it moves to
  // the top and everything above its old place drops one step. With nothing
  // hovered or open, the last one you looked at stays on top.
  const [stack, setStack] = useState<Cert[]>(() => certs.slice(0, PILE).reverse());
  const shown = hover ?? certs.find((c) => c.title === open) ?? stack[stack.length - 1];
  if (stack[stack.length - 1] !== shown) {
    setStack([...stack.filter((c) => c !== shown), shown].slice(-PILE));
  }

  const pager = usePager(certs, PER_PAGE, ".ct-row-btn");
  // A row left open on another page closes when you move pages.
  function go(to: number) {
    setOpen(null);
    pager.go(to);
  }

  function see(c: Cert) {
    setViewing(c);
    const d = dialogRef.current;
    if (!d) return;
    d.showModal();
    // Focus the sheet itself, so the close button doesn't light up on a mouse
    // click; Tab still reaches the link and the button.
    d.focus();
  }

  return (
    <section ref={ref} className="ct" aria-labelledby="ct-title" data-in={inView || undefined}>
      <div className="wrap">
        <header className="ct-head">
          <h2 id="ct-title" className="ct-title">
            Certified.
          </h2>
          <p className="ct-intro muted">
            {certs.length} courses and certifications, newest first. Open one to see what it is and
            check it where it was issued.
          </p>
        </header>

        <div className="ct-grid">
          <figure className="ct-stage" aria-hidden="true">
            <div className="ct-pile">
              {stack.map((c, i) => {
                const top = i === stack.length - 1;
                const style = { "--i": i, "--n": stack.length } as CSSProperties;
                return c.image ? (
                  <img
                    key={c.title}
                    src={c.image.src}
                    {...mediaImageProps(c.image.src, "(min-width: 640px) 450px, 72vw")}
                    alt=""
                    width={c.image.width}
                    height={c.image.height}
                    loading="lazy"
                    decoding="async"
                    className="ct-card"
                    data-top={top || undefined}
                    style={style}
                  />
                ) : (
                  <span
                    key={c.title}
                    className="ct-card ct-paper"
                    data-top={top || undefined}
                    style={style}
                  >
                    <PaperCard c={c} />
                  </span>
                );
              })}
            </div>
            <figcaption className="ct-caption">
              <span className="ct-count mono">
                {pad(certs.indexOf(shown) + 1)} / {pad(certs.length)}
              </span>
              <span className="ct-caption-title">{shown.title}</span>
              <span className="ct-caption-meta">
                {shown.issuer} · {shown.date}
              </span>
            </figcaption>
          </figure>

          <div ref={pager.box}>
            <ol
              key={pager.current}
              {...pager.listProps}
              className="ct-list"
              start={pager.start + 1}
              onPointerLeave={() => setHover(null)}
            >
              {pager.visible.map((c, i) => {
                const id = `${base}-${pager.start + i}`;
                const isOpen = open === c.title;
                return (
                  <li
                    key={c.title}
                    className="ct-row"
                    data-open={isOpen || undefined}
                    data-on={shown === c || undefined}
                    style={{ "--n": i } as CSSProperties}
                    onPointerEnter={() => setHover(c)}
                  >
                    <h3 className="ct-row-h">
                      <button
                        type="button"
                        className="ct-row-btn"
                        aria-expanded={isOpen}
                        aria-controls={id}
                        onFocus={() => setHover(c)}
                        onBlur={() => setHover(null)}
                        onClick={() => {
                          setHover(null);
                          setOpen(isOpen ? null : c.title);
                        }}
                      >
                        <span className="ct-badge-slot" aria-hidden="true">
                          <IssuerLogo issuer={c.issuer} />
                        </span>
                        <span className="ct-row-text">
                          <span className="ct-row-title">{c.title}</span>
                          <span className="ct-row-meta">
                            {c.issuer} · {c.date}
                          </span>
                        </span>
                        <span className="ct-plus" aria-hidden="true" />
                      </button>
                    </h3>
                    <div id={id} className="ct-more" inert={!isOpen}>
                      <div className="ct-more-in">
                        <dl className="ct-facts">
                          <div>
                            <dt>Type</dt>
                            <dd>{c.type}</dd>
                          </div>
                          {c.credential && (
                            <div>
                              <dt>Credential</dt>
                              <dd className="mono">{c.credential}</dd>
                            </div>
                          )}
                        </dl>
                        <div className="ct-actions">
                          {c.image ? (
                            <button type="button" className="ct-see" onClick={() => see(c)}>
                              See the certificate
                            </button>
                          ) : (
                            c.file && (
                              <a href={c.file} target="_blank" rel="noreferrer" className="ct-see">
                                See the certificate (PDF)
                                <span className="sr-only"> (opens in a new tab)</span>
                              </a>
                            )
                          )}
                          <a
                            href={c.verifyLink}
                            target="_blank"
                            rel="noreferrer"
                            className="arrow-link"
                          >
                            Check it on {host(c.verifyLink)} <span aria-hidden="true">↗</span>
                            <span className="sr-only">(opens in a new tab)</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <Pager label="Certificate pages" current={pager.current} pages={pager.pages} go={go} />
          </div>
        </div>
      </div>

      {/* A click on the backdrop closes it too; Esc and the Close button are the keyboard ways. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={dialogRef}
        className="ct-dialog"
        aria-labelledby={`${base}-view-title`}
        tabIndex={-1}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        {viewing?.image && (
          <figure className="ct-view">
            <div className="ct-view-frame">
              <img
                src={viewing.image.src}
                {...mediaImageProps(viewing.image.src, "min(1040px, 100vw)")}
                alt={viewing.image.alt}
                width={viewing.image.width}
                height={viewing.image.height}
              />
            </div>
            <figcaption className="ct-view-bar">
              <div className="ct-view-text">
                <span id={`${base}-view-title`} className="ct-view-title">
                  {viewing.title}
                </span>
                <span className="ct-view-meta">
                  {viewing.issuer} · {viewing.date}
                </span>
              </div>
              {viewing.file && (
                <a
                  href={viewing.file}
                  target="_blank"
                  rel="noreferrer"
                  className="arrow-link ct-view-check"
                >
                  Open the PDF <span aria-hidden="true">↗</span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
              <a
                href={viewing.verifyLink}
                target="_blank"
                rel="noreferrer"
                className="arrow-link ct-view-check"
              >
                Check it on {host(viewing.verifyLink)} <span aria-hidden="true">↗</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </figcaption>
          </figure>
        )}
        <button
          type="button"
          className="ct-view-close"
          aria-label="Close certificate"
          onClick={() => dialogRef.current?.close()}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </dialog>
    </section>
  );
}
