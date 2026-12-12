import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "react-router-dom";
import { PERSON } from "../data";
import { useAboutLive } from "../aboutLive";
import { useCertsLive } from "../certsLive";
import { RdModeContext, useInView } from "../shared";
import SelectedWork from "./SelectedWork";
import CodeFooter from "./CodeFooter";
import FlipBook from "./home/FlipBook";
import HomeSections, { Skills } from "./home/HomeSections";
import LatestWriting from "./home/LatestWriting";
import OneLineFacts from "./home/OneLineFacts";
import { OpeningOverlay, useBoxSizes, useOpening } from "./Opening";

const BASE = "/new/code";
/* The same headshot with its light studio backdrop lifted out on this Mac
   (Apple Vision), so in dark mode she stands on the page's own navy. */
const HEADSHOT_CUTOUT = "/redesign/portrait/headshot-cutout.webp";

/** Real number, from this browser's navigation timing. */
function useDomReady() {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const nav = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    if (nav && nav.domContentLoadedEventEnd > 0) setMs(Math.round(nav.domContentLoadedEventEnd));
  }, []);
  return ms;
}

/** Counts up to `to` once it scrolls into view; screen readers get the number. */
function Stat({ to, suffix = "", label }: { to: number; suffix?: string; label: string }) {
  const { ref, inView } = useInView<HTMLDivElement>(0.4);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to]);

  return (
    <div ref={ref} className="c-stat">
      <dt>{label}</dt>
      <dd>
        <span aria-hidden="true">
          {n}
          {suffix}
        </span>
        <span className="sr-only">
          {to}
          {suffix}
        </span>
      </dd>
    </div>
  );
}

const PHONE = "(max-width: 639px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Preview only: ?flip=1 on a phone shows the home as a book of pages. */
function useFlip() {
  const [params] = useSearchParams();
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
  return params.get("flip") === "1" && phone;
}

export default function CodeHome() {
  const domReady = useDomReady();
  const live = useAboutLive();
  const certs = useCertsLive();
  const { phase, skip } = useOpening();
  // Whether the opening plays on this visit (decided once, on first render).
  const [opening] = useState(phase !== "done");
  const heroRef = useRef<HTMLElement>(null);
  useBoxSizes(heroRef, phase);
  const showReady = phase === "ready" || phase === "done";
  const dark = useContext(RdModeContext) === "dark";
  const flip = useFlip();

  const hero = (
    <section className="c-hero" aria-labelledby="c-name" ref={heroRef} data-phase={phase}>
      <div className="c-portrait" data-box="img.portrait" data-cutout={dark || undefined}>
        <img
          src={dark ? HEADSHOT_CUTOUT : PERSON.photos.headshot}
          alt="Illona Addae, in a black turtleneck, black and white studio portrait"
          width={895}
          height={1067}
          fetchPriority="high"
        />
        <div className="c-scrim" aria-hidden="true" />
      </div>

      <div className="wrap c-hero-copy">
        <div className="c-hero-text">
          <p className="c-readout mono" aria-label="Page load details" data-box="p.readout">
            <span>GET /</span>
            <span className="c-ok">200</span>
            {domReady !== null && showReady && (
              <span className="c-ready">DOM ready in {domReady} ms</span>
            )}
          </p>
          <h1 id="c-name" className="c-name" data-box="h1">
            Illona
            <br />
            Addae
          </h1>
          <p className="c-lede" data-box="p.lede">
            Software engineer in Accra.{" "}
            <span className="muted">
              I build both halves: the page people see, and the bookings, payments and dashboards
              behind it. Nothing gets lost in the hand-off when one person builds both.
            </span>
          </p>
          <div className="c-actions" data-box="div.actions">
            <Link
              to={`${BASE}/book`}
              className={`rd-btn rd-btn-primary${opening && phase === "done" ? " op-pulse" : ""}`}
            >
              Book a call
            </Link>
            <Link to={`${BASE}/projects`} className="rd-btn rd-btn-secondary">
              See projects
            </Link>
            <a
              className="rd-btn rd-btn-secondary"
              href={live.resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Download CV
              <span className="sr-only"> (PDF, opens in a new tab)</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );

  // In numbers, live from the dashboard.
  const numbers = (
    <section className="wrap c-facts" aria-labelledby="c-facts-title">
      <h2 id="c-facts-title" className="sr-only">
        In numbers
      </h2>
      <dl className="c-stats">
        <Stat to={live.yearsExperience} suffix="+" label="Years building for the web" />
        <Stat to={live.studentsMentored} suffix="+" label="Students mentored" />
        <Stat to={certs.length} label="Courses and certifications" />
        <Stat to={live.techTalks} label="Tech talks given" />
      </dl>
    </section>
  );

  // Closing.
  const hello = (
    <section className="wrap c-hello" aria-labelledby="c-hello-title">
      <h2 id="c-hello-title" className="c-hello-title">
        Say hello.
      </h2>
      <p className="muted c-hello-sub">I reply {PERSON.replyTime}.</p>
      <ul className="c-hello-pills">
        <li>
          <Link to={`${BASE}/book`} className="pill">
            Book a call
          </Link>
        </li>
        <li>
          <Link to={`${BASE}/brief`} className="pill">
            Send a project brief
          </Link>
        </li>
        <li>
          <Link to={`${BASE}/hello`} className="pill">
            Send a message
          </Link>
        </li>
      </ul>
    </section>
  );

  return (
    <>
      <Helmet>
        <title>Illona Addae, software engineer in Accra</title>
      </Helmet>

      {/* ---------- hero ---------- */}
      {opening && <OpeningOverlay phase={phase} onSkip={skip} />}

      {flip ? (
        <FlipBook
          pages={[
            { label: "Intro", content: hero },
            { label: "In numbers", content: numbers },
            { label: "Certificates", content: <OneLineFacts /> },
            { label: "Projects", content: <SelectedWork /> },
            { label: "Skills", content: <Skills /> },
            { label: "Writing", content: <LatestWriting /> },
            { label: "Say hello", content: hello },
            { label: "Links", content: <CodeFooter /> },
          ]}
        />
      ) : (
        <>
          {hero}
          {numbers}
          <SelectedWork />
          <HomeSections />
          {hello}
        </>
      )}
    </>
  );
}
