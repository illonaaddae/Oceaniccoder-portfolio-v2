import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { isTodo, type Niche, type Shot, type Todo } from "./data";

/* ---------- theme ---------- */

/** The page's resolved theme, so screenshots can match it. */
export const RdModeContext = createContext<"light" | "dark">("light");

/** The screenshot for the current theme: the site's dark screen on a dark page. */
export function useShotSrc(shot: Shot | undefined): string | undefined {
  const mode = useContext(RdModeContext);
  return mode === "dark" && shot?.dark ? shot.dark : shot?.src;
}

export type ThemePref = "light" | "dark" | "system";
const THEME_KEY = "oc-rd-theme";

function systemTheme(): "light" | "dark" {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useRdTheme() {
  // Light unless the visitor picked dark with the sun/moon button; the
  // device's setting doesn't decide it (Illona, 2026-12-12). A "system"
  // saved by the old three-way switch counts as no choice.
  const [pref, setPref] = useState<ThemePref>(() =>
    localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light",
  );
  const [system, setSystem] = useState<"light" | "dark">(systemTheme);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = () => setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const choose = (next: ThemePref) => {
    setPref(next);
    localStorage.setItem(THEME_KEY, next);
  };

  return { pref, resolved: pref === "system" ? system : pref, choose };
}

const SunIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
const MoonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
  </svg>
);
const SystemIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="3" y="4" width="18" height="12" rx="1.5" />
    <path d="M8 20h8M12 16v4" />
  </svg>
);

export function ThemeSwitch({ pref, choose }: { pref: ThemePref; choose: (p: ThemePref) => void }) {
  const options: Array<[ThemePref, string, ReactNode]> = [
    ["light", "Light theme", <SunIcon key="l" />],
    ["dark", "Dark theme", <MoonIcon key="d" />],
    ["system", "Match my device", <SystemIcon key="s" />],
  ];
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      {options.map(([value, label, icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={pref === value}
          aria-label={label}
          title={label}
          onClick={() => choose(value)}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

/* ---------- Accra clock ---------- */

function accraTime() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
}

export function AccraClock({ className }: { className?: string }) {
  const [time, setTime] = useState(accraTime);
  useEffect(() => {
    const id = window.setInterval(() => setTime(accraTime()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className={className}>
      Accra <time aria-label={`${time} in Accra`}>{time}</time>
    </span>
  );
}

/* ---------- route focus: new page, focus moves to its main ---------- */

/** Where each history entry was scrolled to, for Back and Forward. */
const scrolledTo = new Map<string, number>();

/**
 * Scroll back to `y` once the page is tall enough: lists that load their rows
 * grow after the first paint. Gives up after two seconds, or as soon as the
 * visitor scrolls or types themselves.
 */
function restoreScroll(y: number) {
  const until = performance.now() + 2000;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) {
      window.removeEventListener(e, stop);
    }
  };
  for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    window.addEventListener(e, stop, { passive: true });
  }
  const tick = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) < 2 || performance.now() > until) stop();
    else frame = requestAnimationFrame(tick);
  };
  tick();
  return stop;
}

/** The last address and scroll position seen on each page, for "back to" links. */
const lastVisit = new Map<string, { search: string; y: number }>();

/**
 * A link back to a page the visitor came from, such as "All projects" on a
 * case study: the same address (`?client=12`) and, through
 * `RETURN_STATE`, the same scroll position, as if they had pressed Back.
 */
export function returnTo(pathname: string): string {
  return pathname + (lastVisit.get(pathname)?.search ?? "");
}
export const RETURN_STATE = { returning: true } as const;

export function useRouteFocus() {
  const { pathname, search, key, state } = useLocation();
  const navType = useNavigationType();
  const first = useRef(true);

  // Remember the scroll position of the entry being looked at.
  const here = useRef({ key, pathname, search });
  here.current = { key, pathname, search };
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      // Read where we are now, not in the frame: a click may change page first.
      const at = here.current;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        scrolledTo.set(at.key, window.scrollY);
        lastVisit.set(at.pathname, { search: at.search, y: window.scrollY });
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  // Keep the address current too: "Show more" changes it without a scroll.
  useEffect(() => {
    const prev = lastVisit.get(pathname);
    lastVisit.set(pathname, { search, y: prev?.y ?? window.scrollY });
  }, [pathname, search]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById("rd-main")?.focus({ preventScroll: true });
    const returning = (state as { returning?: boolean } | null)?.returning === true;
    const saved =
      navType === "POP" ? scrolledTo.get(key) : returning ? lastVisit.get(pathname)?.y : undefined;
    if (saved !== undefined) return restoreScroll(saved);
    window.scrollTo(0, 0);
    // A new page starts at the top; only the path changing counts as one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}

/* ---------- preview dock ---------- */

export function PreviewDock({ niche, extra }: { niche: Niche; extra?: ReactNode }) {
  const { pathname } = useLocation();
  const rest = pathname.replace(/^\/new\/(series|code)/, "");
  const other = (n: Niche) => `/new/${n}${rest}`;
  return (
    <nav className="dock" aria-label="Preview: switch niche">
      <span aria-hidden="true">preview</span>
      <Link to={other("series")} aria-current={niche === "series" ? "true" : undefined}>
        Series
      </Link>
      <Link to={other("code")} aria-current={niche === "code" ? "true" : undefined}>
        Code
      </Link>
      {extra}
    </nav>
  );
}

/* ---------- small pieces ---------- */

export function TodoNote({ value }: { value: Todo }) {
  return (
    <span className="todo">
      <b>to fill in</b>
      <span>{value.todo}</span>
    </span>
  );
}

export function TextOrTodo({ value }: { value: string | Todo }) {
  return isTodo(value) ? <TodoNote value={value} /> : <>{value}</>;
}

/** `sizes` is how wide the screenshot shows; it picks the Blob copy to load. */
type ShotProps = { shot: Shot; url?: string; eager?: boolean; sizes?: string };

export function BrowserShot({ shot, url, eager, sizes = "100vw" }: ShotProps) {
  const src = useShotSrc(shot);
  return (
    <figure className="browser" style={{ margin: 0 }}>
      <div className="browser-bar" aria-hidden="true">
        <span className="browser-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="browser-url">{url?.replace(/^https?:\/\//, "") ?? ""}</span>
      </div>
      <img
        src={src}
        {...mediaImageProps(src, sizes)}
        alt={shot.alt}
        width={shot.width}
        height={shot.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </figure>
  );
}

/**
 * The site open on a laptop: a dark screen bezel with the camera notch, a
 * slim browser bar, and the aluminium base underneath, wider than the lid.
 */
export function LaptopShot({ shot, url, eager, sizes = "100vw" }: ShotProps) {
  const src = useShotSrc(shot);
  return (
    <figure className="laptop" style={{ margin: 0 }}>
      <div className="laptop-lid">
        <div className="laptop-screen">
          <div className="browser-bar" aria-hidden="true">
            <span className="browser-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="browser-url">{url?.replace(/^https?:\/\//, "") ?? ""}</span>
          </div>
          <img
            src={src}
            {...mediaImageProps(src, sizes)}
            alt={shot.alt}
            width={shot.width}
            height={shot.height}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
          />
        </div>
      </div>
      <div className="laptop-base" aria-hidden="true" />
    </figure>
  );
}

export function PhoneShot({ shot, eager, sizes = "100vw" }: Omit<ShotProps, "url">) {
  const src = useShotSrc(shot);
  return (
    <figure className="phone" style={{ margin: 0 }}>
      <img
        src={src}
        {...mediaImageProps(src, sizes)}
        alt={shot.alt}
        width={shot.width}
        height={shot.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
      />
    </figure>
  );
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Marks an element as "in view" once it scrolls in, for reveal motion. With
 * reduced motion on, or without IntersectionObserver, it is in view at once.
 */
export function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, inView };
}
