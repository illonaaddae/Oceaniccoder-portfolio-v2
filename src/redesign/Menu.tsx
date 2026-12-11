/* global HTMLDialogElement */
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import type { ThemePref } from "./shared";
import { ThemeSwitch } from "./shared";

export interface NavItem {
  to: string;
  label: string;
}

/**
 * Phone menu: a full-screen sheet with big page names, one per line, the
 * current page marked. Native <dialog> gives focus trapping and Esc for free.
 */
export function PhoneMenu({
  open,
  onClose,
  items,
  pref,
  choose,
  footer,
  themeControl,
}: {
  open: boolean;
  onClose: () => void;
  items: NavItem[];
  pref: ThemePref;
  choose: (p: ThemePref) => void;
  footer?: React.ReactNode;
  /** Replaces the default theme switch, so each niche can bring its own. */
  themeControl?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Navigating closes the menu.
  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on route change
  }, [pathname]);

  return (
    <dialog ref={ref} className="menu-sheet" aria-label="Menu" onClose={onClose}>
      <div className="menu-top">
        <span className="mono muted">Menu</span>
        <button type="button" className="rd-btn rd-btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
      <nav aria-label="Pages">
        <ul>
          {items.map((item) => {
            const current =
              pathname === item.to ||
              ((item.to.endsWith("/work") || item.to.endsWith("/projects")) &&
                pathname.startsWith(item.to));
            return (
              <li key={item.to}>
                <Link to={item.to} aria-current={current ? "page" : undefined}>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="menu-bottom">
        {themeControl ?? <ThemeSwitch pref={pref} choose={choose} />}
        {footer}
      </div>
    </dialog>
  );
}
