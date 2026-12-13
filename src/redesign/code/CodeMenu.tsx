/* global HTMLDialogElement */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { IconType } from "react-icons";
import { Link, useLocation } from "react-router-dom";
import { LuArrowRight, LuArrowUpRight } from "react-icons/lu";
import { AccraClock } from "../shared";
import "./menu.css";

/**
 * The phone menu ("Tide", her pick of 2026-12-12). It opens as a circle out of
 * the hamburger, the page names rise in one by one with a short line under
 * each, and a slow wave runs along the bottom. White in light mode, the site's
 * navy in dark. The native <dialog> gives the focus trap, Esc, and focus back
 * to the hamburger on close; after a link in it changes the page, focus goes
 * to the new page's main instead, as on any other page change.
 */

export interface MenuLink {
  to: string;
  label: string;
  /** One short, true line under the name. */
  hint: string;
}

export interface MenuSocial {
  label: string;
  href: string;
  Icon: IconType;
}

interface Props {
  open: boolean;
  onClose: () => void;
  items: MenuLink[];
  book: MenuLink;
  email: string;
  socials: MenuSocial[];
  /** The site's own sun/moon theme button (never the three-way switch). */
  themeControl: ReactNode;
}

const CLOSE_MS = 320;

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

function isCurrent(pathname: string, to: string) {
  if (pathname === to) return true;
  return to.endsWith("/projects") && pathname.startsWith(`${to}/`);
}

export function CodeMenu({ open, onClose, items, book, email, socials, themeControl }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const [closing, setClosing] = useState(false);
  /** The menu is closing because a link in it changed the page. */
  const leftByLink = useRef(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      // The circle grows out of the hamburger that opened it.
      const btn = document.querySelector(".c-head-menu");
      if (btn) {
        const r = btn.getBoundingClientRect();
        d.style.setProperty("--ox", `${r.left + r.width / 2}px`);
        d.style.setProperty("--oy", `${r.top + r.height / 2}px`);
      }
      setClosing(false);
      d.showModal();
    }
    if (!open && d.open) {
      d.close();
      // The page change already moved focus to main, but the open dialog made
      // main inert then, and closing hands focus back to the hamburger.
      if (leftByLink.current) {
        leftByLink.current = false;
        requestAnimationFrame(() =>
          document.getElementById("rd-main")?.focus({ preventScroll: true }),
        );
      }
    }
  }, [open]);

  // Navigating closes the menu.
  useEffect(() => {
    if (ref.current?.open) leftByLink.current = true;
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on route change
  }, [pathname]);

  const requestClose = () => {
    if (closing) return;
    if (reducedMotion()) {
      onClose();
      return;
    }
    setClosing(true);
    window.setTimeout(onClose, CLOSE_MS);
  };

  return (
    // tabIndex -1: Chrome makes the scrolling box a Tab stop of its own,
    // ringed, after the last control. The controls inside stay in order.
    <dialog
      ref={ref}
      className="mx"
      aria-label="Menu"
      tabIndex={-1}
      data-closing={closing || undefined}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClose={onClose}
    >
      <div className="mx-top">
        <span className="mx-name">Illona Addae</span>
        <button type="button" className="mx-x" aria-label="Close menu" onClick={requestClose}>
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Pages" className="mx-nav">
        <ul className="mx-list">
          {items.map((item, i) => {
            const current = isCurrent(pathname, item.to);
            return (
              <li key={item.to} style={{ "--i": i } as CSSProperties}>
                <Link to={item.to} className="mx-link" aria-current={current ? "page" : undefined}>
                  <span className="mx-num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="mx-label">
                    <span className="mx-word">{item.label}</span>
                    <span className="mx-hint">{item.hint}</span>
                  </span>
                  {current ? (
                    <span className="mx-here">You're here</span>
                  ) : (
                    <LuArrowUpRight className="mx-arrow" aria-hidden="true" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mx-foot" style={{ "--i": items.length } as CSSProperties}>
        <Link
          to={book.to}
          className="mx-book"
          aria-current={isCurrent(pathname, book.to) ? "page" : undefined}
        >
          <span className="mx-book-text">
            <span className="mx-book-label">{book.label}</span>
            <span className="mx-book-hint">{book.hint}</span>
          </span>
          <span className="mx-book-go" aria-hidden="true">
            <LuArrowRight />
          </span>
        </Link>

        <div className="mx-reach">
          <a className="mx-mail" href={`mailto:${email}`}>
            {email}
          </a>
          <ul className="mx-social">
            {socials.map(({ label, href, Icon }) => (
              <li key={label}>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} (opens in a new tab)`}
                >
                  <Icon aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="mx-bar">
          {themeControl}
          <AccraClock className="mx-clock" />
        </div>
      </div>

      <svg className="mx-wave" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 30 C 100 10 200 10 300 30 S 500 50 600 30 S 800 10 900 30 S 1100 50 1200 30 V60 H0 Z" />
        <path d="M0 38 C 100 22 200 22 300 38 S 500 54 600 38 S 800 22 900 38 S 1100 54 1200 38 V60 H0 Z" />
      </svg>
    </dialog>
  );
}
