import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { isTodo, type Shot, type Todo } from "./data";

/* ---------- theme ---------- */

/** The page's resolved theme, so screenshots can match it. */
export const RdModeContext = createContext<"light" | "dark">("light");

/** The screenshot for the current theme: the site's dark screen on a dark page. */
export function useShotSrc(shot: Shot | undefined): string | undefined {
  const mode = useContext(RdModeContext);
  return mode === "dark" && shot?.dark ? shot.dark : shot?.src;
}

export type ThemePref = "light" | "dark";
const THEME_KEY = "oc-rd-theme";

export function useRdTheme() {
  // Light unless the visitor picked dark with the sun/moon button; the
  // device's setting doesn't decide it (Illona, 2026-12-12). Anything else
  // saved (the old three-way switch's "system") counts as no choice.
  const [pref, setPref] = useState<ThemePref>(() =>
    localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light",
  );
  const choose = (next: ThemePref) => {
    setPref(next);
    localStorage.setItem(THEME_KEY, next);
  };

  return { pref, resolved: pref, choose };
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
    window.scrollTo({ top: y, left: 0, behavior: "instant" });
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
  // The site mounts fresh when the visitor comes in from a client page or the
  // dashboard (the older frame): that is a page change too, so it starts with
  // no path shown. Every first load is a POP; a link in is a PUSH or REPLACE,
  // and Back into the site is a POP to an entry whose scroll was kept.
  const arrived = navType !== "POP" || scrolledTo.has(key);
  const shownPath = useRef<string | null>(arrived ? null : pathname);

  // Scroll positions are this hook's to restore (below), not the browser's,
  // which would jump before a page's rows have loaded.
  useEffect(() => {
    const history = window.history;
    if (!("scrollRestoration" in history)) return;
    const before = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => {
      history.scrollRestoration = before;
    };
  }, []);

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

  // Only a new path moves focus: compared with the path shown, not a first
  // run flag, which Strict Mode's second run would get past on load. A
  // layout effect, so the scroll happens before the page transition takes
  // its picture of the new page.
  useLayoutEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    document.getElementById("rd-main")?.focus({ preventScroll: true });
    const returning = (state as { returning?: boolean } | null)?.returning === true;
    const saved =
      navType === "POP" ? scrolledTo.get(key) : returning ? lastVisit.get(pathname)?.y : undefined;
    if (saved !== undefined) return restoreScroll(saved);
    // Instant: the site's CSS asks for smooth scrolling, which would glide
    // up under the page transition instead of starting the page at the top.
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    // A new page starts at the top; only the path changing counts as one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}

/* ---------- small pieces ---------- */

/** A "to fill in" note while developing; nothing in a production build. */
export function TodoNote({ value }: { value: Todo }) {
  if (!import.meta.env.DEV) return null;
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
