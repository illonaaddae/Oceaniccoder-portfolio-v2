import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { LuMenu } from "react-icons/lu";
import { sitePath } from "../base";
import type { ThemePref } from "../shared";

/*
 * Code header. Reference: Cloudstudio on Mobbin. Name on the left; the pages
 * as plain links on the right, then the theme icon and one solid button for
 * the action that matters.
 */

interface Props {
  nav: Array<{ to: string; label: string }>;
  resolved: "light" | "dark";
  choose: (p: ThemePref) => void;
  onMenu: () => void;
  menuOpen: boolean;
}

function Sun() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Moon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Sun in dark mode (switch to light), moon in light mode (switch to dark). */
export function ThemeButton({
  resolved,
  choose,
  withLabel = false,
}: Pick<Props, "resolved" | "choose"> & { withLabel?: boolean }) {
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={withLabel ? "c-theme c-theme-labelled" : "c-theme"}
      onClick={() => choose(next)}
      aria-label={withLabel ? undefined : `Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      {resolved === "dark" ? <Sun /> : <Moon />}
      {withLabel && <span>{next === "dark" ? "Dark theme" : "Light theme"}</span>}
    </button>
  );
}

export default function Header({ nav, resolved, choose, onMenu, menuOpen }: Props) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="c-head" data-scrolled={scrolled || undefined}>
      <div className="c-head-row">
        <Link to={sitePath()} className="c-head-name">
          <span className="c-head-mark" aria-hidden="true" />
          Illona Addae
        </Link>

        <nav className="c-head-nav" aria-label="Main">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="c-head-end">
          <ThemeButton resolved={resolved} choose={choose} />
          <Link to={sitePath("book")} className="rd-btn rd-btn-secondary c-head-book">
            Book a call <span aria-hidden="true">→</span>
          </Link>
          <button
            type="button"
            className="c-head-menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-label="Menu"
            onClick={onMenu}
          >
            <LuMenu aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
