import React from "react";
import { flushSync } from "react-dom";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { RdModeContext, useRdTheme } from "@/redesign/shared";
import { PERSON } from "@/redesign/data";
import { ThemeButton } from "@/redesign/code/Header";
import "@/redesign/redesign.css";
import "@/redesign/code/code.css";
import "@/redesign/hello.css";
import "@/redesign/brief.css";
import "@/redesign/pay/pay.css";
import "@/redesign/pay/quote.css";
import "@/redesign/pay/client.css";

/**
 * Frame for every client-facing quote page in the new look: name, email and
 * theme switch, noindex, print-friendly. Pages not yet rebuilt keep working:
 * client.css maps their old colour variables onto the new tokens.
 */
export default function QuoteShell({
  title,
  width = "quote",
  children,
}: {
  title: string;
  width?: "narrow" | "quote" | "wide";
  children: React.ReactNode;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const { resolved, choose } = useRdTheme();
  // Tailwind sizes are rem-based, so scale the root while a quote page is open
  // (about +6%). Restored on unmount; print resets it in index.css.
  React.useEffect(() => {
    const el = document.documentElement;
    const previous = el.style.fontSize;
    el.style.fontSize = "106.25%";
    return () => {
      el.style.fontSize = previous;
    };
  }, []);
  // Paper is always light, and collapsed <details> (left out of print and
  // PDF) print open. beforeprint can fire more than once per print.
  const [printing, setPrinting] = React.useState(false);
  React.useEffect(() => {
    const closed: Array<{ open: boolean }> = [];
    const before = () => {
      flushSync(() => setPrinting(true));
      rootRef.current?.querySelectorAll("details").forEach((d) => {
        if (!d.open) {
          closed.push(d);
          d.open = true;
        }
      });
    };
    const after = () => {
      closed.splice(0).forEach((d) => {
        d.open = false;
      });
      setPrinting(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const mode = printing ? "light" : resolved;
  return (
    <RdModeContext.Provider value={mode}>
      <div ref={rootRef} className="rd code pay qt qt-shell" data-niche="code" data-mode={mode}>
        <Helmet>
          <title>{`${title} · OceanicCoder`}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <a className="skip" href="#rd-main">
          Skip to content
        </a>
        <header className="c-head">
          <div className="c-head-row">
            <Link className="c-head-name" to="/" aria-label="Illona Addae, go to homepage">
              <span className="c-head-mark" aria-hidden="true" />
              Illona Addae
            </Link>
            <div className="c-head-end">
              <a className="pay-head-mail" href={`mailto:${PERSON.email}`}>
                {PERSON.email}
              </a>
              <ThemeButton resolved={resolved} choose={choose} />
            </div>
          </div>
        </header>
        {/* The site layout already provides <main>; this is its content start. */}
        <div id="rd-main" tabIndex={-1} className="wrap pay-page qt-shell-main" data-width={width}>
          {children}
        </div>
      </div>
    </RdModeContext.Provider>
  );
}

export function QuoteCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border p-5 sm:p-7 shadow-[0_1px_2px_rgba(11,27,43,0.04)] print:border-gray-300 print:break-inside-avoid ${className}`}
      style={{ background: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}
    >
      {children}
    </section>
  );
}

/** One numbered part of the quote document (the number comes from CSS). */
/** A numbered section of the quote document (the number comes from quote.css). */
export function DocSection({
  children,
  className = "",
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`qt-sec ${className}`.trim()}>
      {children}
    </section>
  );
}

export function DocHeading({
  children,
  aside,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <h2 className="qt-h2 qt-h2-num">
      <span>{children}</span>
      {aside}
    </h2>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.12em] mb-3">
      {/* The light theme forces every heading to --text-primary, so the brand
          colour goes on an inner span instead. */}
      <span style={{ color: "var(--accent-teal)" }}>{children}</span>
    </h2>
  );
}

/** Skeleton in the shape of a quote: steps, hero, then two content cards. */
export function QuoteLoading({ label = "Loading your quote…" }: { label?: string } = {}) {
  const bar = (w: string) => (
    <div className={`h-3 rounded-full ${w}`} style={{ background: "var(--bg-tertiary)" }} />
  );
  return (
    <div className="space-y-6 motion-safe:animate-pulse" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="grid grid-cols-4 gap-2 sm:flex sm:gap-3" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-8 rounded-full sm:w-28"
            style={{ background: "var(--bg-tertiary)" }}
          />
        ))}
      </div>
      <div
        aria-hidden
        className="h-48 rounded-2xl opacity-60"
        style={{ background: "var(--code-bg)" }}
      />
      {[0, 1].map((i) => (
        <QuoteCard key={i}>
          <div className="space-y-3" aria-hidden>
            {bar("w-24")}
            {bar("w-full")}
            {bar("w-5/6")}
            {bar("w-2/3")}
          </div>
        </QuoteCard>
      ))}
    </div>
  );
}

/** Shown while a quote page's code chunk downloads, so clients never see the site spinner. */
export function QuoteRouteFallback() {
  return (
    <QuoteShell title="Your quote">
      <QuoteLoading />
    </QuoteShell>
  );
}

export function QuoteError({
  message,
  onRetry,
  title = "Something went wrong",
  headingLevel = 1,
  announce = false,
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
  /** 2 inside a dialog or page that already has its own h1. */
  headingLevel?: 1 | 2;
  /** It replaced what the reader was using: announce the message and move focus to it. */
  announce?: boolean;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const messageRef = React.useRef<React.ComponentRef<"p">>(null);
  React.useEffect(() => {
    if (announce) messageRef.current?.focus();
  }, [announce]);
  // A whole page (level 1) uses the new frame's page heading, like the code
  // screen; the dashboard preview (level 2) keeps the card.
  if (headingLevel === 1)
    return (
      <div className="ag">
        <h1 className="pay-h1">{title}</h1>
        <p
          ref={messageRef}
          role={announce ? "alert" : undefined}
          tabIndex={announce ? -1 : undefined}
          className="pay-lede ag-message"
        >
          {message}
        </p>
        {onRetry && (
          <div className="ag-actions">
            <button type="button" onClick={onRetry} className="rd-btn rd-btn-primary">
              Try again
            </button>
          </div>
        )}
      </div>
    );
  return (
    <QuoteCard className="text-center">
      <Heading className="text-2xl font-bold mb-2" style={{ color: "var(--text-primary)" }}>
        {title}
      </Heading>
      <p
        ref={messageRef}
        role={announce ? "alert" : undefined}
        tabIndex={announce ? -1 : undefined}
        className="mb-4 [overflow-wrap:anywhere] focus:outline-none"
        style={{ color: "var(--text-primary)" }}
      >
        {message}
      </p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="rd-btn rd-btn-primary">
          Try again
        </button>
      )}
    </QuoteCard>
  );
}
