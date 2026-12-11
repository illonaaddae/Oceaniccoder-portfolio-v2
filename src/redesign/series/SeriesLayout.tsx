import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { PERSON } from "../data";
import { PhoneMenu } from "../Menu";
import { AccraClock, PreviewDock, RdModeContext, useRdTheme, useRouteFocus } from "../shared";
import { HouseLights } from "./HouseLights";

const BASE = "/new/series";
const NAV = [
  { to: `${BASE}/work`, label: "Episodes" },
  { to: `${BASE}/hello`, label: "Say hello" },
];

const CREDITS: Array<[string, string]> = [
  ["Written and built by", PERSON.name],
  ["Filmed in", "Accra, Ghana"],
  ["Set in", "Geist and Figtree"],
  ["Built with", "React and Vite"],
  ["Hosted on", "Azure"],
];

export default function SeriesLayout() {
  const { pref, resolved, choose } = useRdTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const onHome = pathname === BASE || pathname === `${BASE}/`;
  useRouteFocus();

  return (
    <RdModeContext.Provider value={resolved}>
      <div className="rd series" data-niche="series" data-mode={resolved}>
        <a className="skip" href="#rd-main">
          Skip to content
        </a>

        <header className={`s-header${onHome ? " s-header-over" : ""}`}>
          <div className="wrap s-header-row">
            <Link to={BASE} className="s-mark">
              Illona Addae
            </Link>
            <nav className="s-nav" aria-label="Main">
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="s-header-end">
              <HouseLights pref={pref} choose={choose} />
              <Link to={`${BASE}/book`} className="rd-btn rd-btn-secondary s-book">
                Book a call
              </Link>
              <button
                type="button"
                className="rd-btn rd-btn-secondary s-menu-btn"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
              >
                Menu
              </button>
            </div>
          </div>
        </header>

        <PhoneMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          items={[
            { to: BASE, label: "Home" },
            ...NAV,
            { to: `${BASE}/book`, label: "Book a call" },
          ]}
          pref={pref}
          choose={choose}
          themeControl={<HouseLights pref={pref} choose={choose} />}
          footer={<AccraClock className="mono muted" />}
        />

        <main id="rd-main" tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="s-credits" aria-labelledby="s-credits-title">
          <div className="wrap">
            <h2 id="s-credits-title" className="sr-only">
              Credits
            </h2>
            <dl className="s-credit-list">
              {CREDITS.map(([role, name]) => (
                <div key={role}>
                  <dt>{role}</dt>
                  <dd>{name}</dd>
                </div>
              ))}
            </dl>
            <ul className="s-credit-links">
              <li>
                <a href={`mailto:${PERSON.email}`}>{PERSON.email}</a>
              </li>
              <li>
                <a href={PERSON.github} target="_blank" rel="noreferrer">
                  GitHub
                </a>
              </li>
              <li>
                <a href={PERSON.linkedin} target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              </li>
            </ul>
            <p className="s-credit-base mono muted">
              © {new Date().getFullYear()} oceaniccoder.dev · <AccraClock />
            </p>
          </div>
        </footer>

        <PreviewDock niche="series" />
      </div>
    </RdModeContext.Provider>
  );
}
