import { Link } from "react-router-dom";
import { LuArrowRight, LuArrowUpRight } from "react-icons/lu";
import { IMAGES } from "@/utils/imageUrls";
import { PERSON } from "../data";
import { SOCIAL } from "./social";

const BASE = "/new/code";
/* The live footer's Scrimba Ambassador link, kept with its referral code. */
const SCRIMBA = "https://scrimba.com/?via=u01ap3s";

/**
 * The site footer. From the plan: Until's shape (small labels over large
 * links, the email as a big link of its own), Midday's name set huge and cut
 * off at the bottom, and Mobbin's dark band in dark mode.
 */
export default function CodeFooter() {
  return (
    <footer className="c-footer">
      <div className="wrap">
        <div className="f-top">
          <p className="f-line">Something you want built?</p>
          <div className="f-actions">
            <Link to={`${BASE}/book`} className="f-cta">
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
                <Link to={BASE}>Home</Link>
              </li>
              <li>
                <Link to={`${BASE}/projects`}>Projects</Link>
              </li>
              <li>
                <Link to={`${BASE}/about`}>About</Link>
              </li>
              <li>
                <Link to={`${BASE}/blog`}>Blog</Link>
              </li>
              <li>
                <Link to={`${BASE}/hello`}>Say hello</Link>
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
              <img src={IMAGES.scrimba} alt="" width={28} height={28} loading="lazy" />
              <span>
                <span className="f-scrimba-name">
                  Scrimba Ambassador <span className="f-off">20% off</span>
                </span>
                <span className="f-scrimba-line">Learn to code on Scrimba with my discount</span>
              </span>
              <LuArrowUpRight className="f-scrimba-go" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <figure className="f-verse">
              <blockquote>
                Don&rsquo;t let anyone look down on you because you are young, but set an example
                for the believers in speech, in conduct, in love, in faith and in purity.
              </blockquote>
              <figcaption>1 Timothy 4:12 NIV</figcaption>
            </figure>
          </div>
        </div>

        <div className="f-base">
          <p>
            © {new Date().getFullYear()} {PERSON.name} (Oceaniccoder)
          </p>
          <ul className="f-legal">
            <li>
              <Link to={`${BASE}/privacy`}>Privacy</Link>
            </li>
            <li>
              <Link to={`${BASE}/maintenance-terms`}>Maintenance terms</Link>
            </li>
          </ul>
        </div>
      </div>
      <p className="f-mark" aria-hidden="true">
        {PERSON.name}
      </p>
    </footer>
  );
}
