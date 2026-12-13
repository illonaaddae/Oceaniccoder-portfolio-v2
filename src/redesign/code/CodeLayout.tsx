import { useState, ViewTransition } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { FaGithub, FaInstagram, FaLinkedin, FaXTwitter } from "react-icons/fa6";
import { LuArrowRight, LuArrowUpRight } from "react-icons/lu";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { IMAGES } from "@/utils/imageUrls";
import { MEETING_TYPES, PERSON } from "../data";
import { RdModeContext, useRdTheme, useRouteFocus } from "../shared";
import ChatDrawer from "./chat/ChatDrawer";
import { CodeMenu } from "./CodeMenu";
import Header, { ThemeButton } from "./Header";
import { usePageEdges } from "./usePageEdges";
import { sitePath } from "../base";

const NAV = [
  { to: sitePath("projects"), label: "Projects" },
  { to: sitePath("about"), label: "About" },
  { to: sitePath("blog"), label: "Blog" },
  { to: sitePath("hello"), label: "Say hello" },
];

const SOCIAL = [
  { label: "GitHub", href: PERSON.github, Icon: FaGithub },
  { label: "LinkedIn", href: PERSON.linkedin, Icon: FaLinkedin },
  { label: "X", href: PERSON.x, Icon: FaXTwitter },
  { label: "Instagram", href: PERSON.instagram, Icon: FaInstagram },
];

/* One short, true line under each page in the phone menu. */
const HINTS: Record<string, string> = {
  Home: `${PERSON.role}, ${PERSON.city}`,
  Projects: "Case studies and live sites",
  About: "Career, education and skills",
  Blog: "Articles",
  "Say hello": `Reply ${PERSON.replyTime}`,
};
const minutes = MEETING_TYPES.map((m) => parseInt(m.duration, 10));
const BOOK_HINT = `${Math.min(...minutes)} to ${Math.max(...minutes)} min, on Google Meet or Zoom`;

/* The live footer's Scrimba Ambassador link, kept with its referral code. */
const SCRIMBA = "https://scrimba.com/?via=u01ap3s";

export default function CodeLayout() {
  const { resolved, choose } = useRdTheme();
  const pageRef = usePageEdges(resolved);
  const [menuOpen, setMenuOpen] = useState(false);
  useRouteFocus();
  const { pathname } = useLocation();

  return (
    <RdModeContext.Provider value={resolved}>
      <div ref={pageRef} className="rd code" data-niche="code" data-mode={resolved}>
        <a className="skip" href="#rd-main">
          Skip to content
        </a>

        <Header
          nav={NAV}
          resolved={resolved}
          choose={choose}
          onMenu={() => setMenuOpen(true)}
          menuOpen={menuOpen}
        />

        <CodeMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          items={[{ to: sitePath(), label: "Home" }, ...NAV].map((n) => ({
            ...n,
            hint: HINTS[n.label] ?? "",
          }))}
          book={{ to: sitePath("book"), label: "Book a call", hint: BOOK_HINT }}
          email={PERSON.email}
          socials={SOCIAL}
          themeControl={<ThemeButton resolved={resolved} choose={choose} withLabel />}
        />

        <main id="rd-main" tabIndex={-1}>
          {/* A new page fades and rises in as the old one fades out. The
              router changes pages inside a React transition, which is what
              starts it; browsers without view transitions just swap. Keyed
              by path, so "Show more" and other search changes don't. */}
          <ViewTransition key={pathname} enter="rd-page-in" exit="rd-page-out" default="none">
            <div className="rd-page">
              <Outlet />
            </div>
          </ViewTransition>
        </main>

        {/* From the plan: Until's shape (small labels over large links, the
            email as a big link of its own), Midday's name set huge and cut off
            at the bottom, and Mobbin's dark band in dark mode. */}
        <footer className="c-footer">
          <div className="wrap">
            <div className="f-top">
              <p className="f-line">Something you want built?</p>
              <div className="f-actions">
                <Link to={sitePath("book")} className="f-cta">
                  Book a call <LuArrowRight aria-hidden="true" />
                </Link>
                <a className="f-email" href={`mailto:${PERSON.email}`}>
                  {PERSON.email}
                </a>
              </div>
            </div>

            <div className="f-grid">
              <nav aria-labelledby="ft-pages">
                <h2 id="ft-pages" className="f-label">
                  Pages
                </h2>
                <ul className="f-links">
                  <li>
                    <Link to={sitePath()}>Home</Link>
                  </li>
                  <li>
                    <Link to={sitePath("projects")}>Projects</Link>
                  </li>
                  <li>
                    <Link to={sitePath("about")}>About</Link>
                  </li>
                  <li>
                    <Link to={sitePath("blog")}>Blog</Link>
                  </li>
                  <li>
                    <Link to={sitePath("hello")}>Say hello</Link>
                  </li>
                </ul>
              </nav>
              <div>
                <h2 className="f-label">Elsewhere</h2>
                <ul className="f-links">
                  {SOCIAL.map(({ label, href, Icon }) => (
                    <li key={label}>
                      <a href={href} rel="noreferrer" target="_blank">
                        <Icon className="f-icon" aria-hidden="true" />
                        {label}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="f-side">
                <a className="f-scrimba" href={SCRIMBA} rel="noreferrer" target="_blank">
                  <img
                    src={IMAGES.scrimba}
                    {...mediaImageProps(IMAGES.scrimba, "28px")}
                    alt=""
                    width={28}
                    height={28}
                    loading="lazy"
                  />
                  <span>
                    <span className="f-scrimba-name">
                      Scrimba Ambassador <span className="f-off">20% off</span>
                    </span>
                    <span className="f-scrimba-line">
                      Learn to code on Scrimba with my discount
                    </span>
                  </span>
                  <LuArrowUpRight className="f-scrimba-go" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <figure className="f-verse">
                  <blockquote>
                    Don&rsquo;t let anyone look down on you because you are young, but set an
                    example for the believers in speech, in conduct, in love, in faith and in
                    purity.
                  </blockquote>
                  <figcaption>1 Timothy 4:12 NIV</figcaption>
                </figure>
              </div>
            </div>

            <div className="f-base">
              <p>
                © {new Date().getFullYear()} {PERSON.name} ({PERSON.brand})
              </p>
              <ul className="f-legal">
                <li>
                  <Link to={sitePath("privacy")}>Privacy</Link>
                </li>
                <li>
                  <Link to={sitePath("maintenance-terms")}>Maintenance terms</Link>
                </li>
              </ul>
            </div>
          </div>
          {/* The brand is drawn by CSS (::before), not written as text: it is
              decoration, and contrast checkers would otherwise grade it as
              body text. The © line above carries it for everyone. */}
          <p className="f-mark" aria-hidden="true" data-mark={PERSON.brand} />
        </footer>
        {/* The site assistant, mounted once so the conversation survives page changes. */}
        <ChatDrawer />
      </div>
    </RdModeContext.Provider>
  );
}
