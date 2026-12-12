import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { Helmet } from "react-helmet-async";
import { LuArrowUpRight, LuCode, LuLayoutGrid, LuRows3 } from "react-icons/lu";
import { Link } from "react-router-dom";
import { mediaImageProps } from "@/utils/imageOptimizer";
import type { Project } from "../data";
import { useEarlierProjects, type EarlierProject } from "../earlierLive";
import { useClientProjects } from "../projectsLive";
import { useInView, useShotSrc } from "../shared";
import { ShowMoreButton, useFocusNew, useShowMore } from "./ShowMore";
import { sitePath } from "../base";

const VIEW_KEY = "oc-rd-projects-view";
/** Projects shown at first, and added by each "Show more". */
const STEP = 6;
type View = "images" | "list";

/**
 * Projects index, from the stage-1 plan Illona approved: a big two-tone line
 * on top (Grok's stories page), a thin display bar (Instrument), then Büro's
 * index: two columns of images in different sizes, the right one dropped
 * lower, each with a single caption line under it. Nothing sits beside an
 * image. The List view is the same projects as an index of names, with the
 * image following the row you point at (Freshman).
 */

/** Wide slots show the site's desktop shot; tall slots show the phone. */
function Media({ p, tall, eager }: { p: Project; tall: boolean; eager: boolean }) {
  const desktop = useShotSrc(p.desktop);
  const phone = useShotSrc(p.phone);
  const photo = useShotSrc(p.photo);
  const named = { viewTransitionName: `shot-${p.slug}` } as CSSProperties;
  const load = eager ? "eager" : "lazy";

  if (!p.desktop && p.photo) {
    return (
      <span className="pj-media" data-kind="photo">
        <img
          src={photo}
          {...mediaImageProps(photo, "(min-width: 760px) min(46vw, 600px), 100vw")}
          alt=""
          width={p.photo.width}
          height={p.photo.height}
          loading={load}
          decoding="async"
          style={named}
        />
      </span>
    );
  }
  if (tall && p.phone) {
    return (
      <span className="pj-media" data-kind="phone">
        <img
          src={phone}
          {...mediaImageProps(phone, "(min-width: 760px) min(25vw, 340px), 50vw")}
          alt=""
          width={p.phone.width}
          height={p.phone.height}
          loading={load}
          decoding="async"
        />
      </span>
    );
  }
  if (!p.desktop) {
    // Added in the dashboard without an image: its name, set large on the panel.
    return (
      <span className="pj-media" data-kind="name" aria-hidden="true">
        <span className="pj-media-name">{p.name}</span>
      </span>
    );
  }
  return (
    <span className="pj-media" data-kind="site">
      <img
        src={desktop}
        {...mediaImageProps(desktop, "(min-width: 760px) min(40vw, 520px), 78vw")}
        alt=""
        width={p.desktop.width}
        height={p.desktop.height}
        loading={load}
        decoding="async"
        style={named}
      />
    </span>
  );
}

/** One Büro tile: the image, then name · what I built · who it's for. */
function Tile({ p, i }: { p: Project; i: number }) {
  const { ref, inView } = useInView<HTMLDivElement>(0.15);
  // Büro: landscape images down the left, taller ones down the right. A
  // project with no phone screen (one added in the dashboard) stays wide.
  const tall = i % 2 === 1 && !(p.liveId && !p.phone);
  return (
    <div
      ref={ref}
      role="listitem"
      className="pj-tile"
      data-tall={tall || undefined}
      data-in={inView || undefined}
    >
      <Link to={sitePath(`projects/${p.slug}`)} className="pj-card" viewTransition>
        <span className="pj-frame">
          <Media p={p} tall={tall} eager={i < 2} />
          {/* Always on screen, so it's clear the tile opens; the words
              slide out on hover or focus. */}
          <span className="pj-open" aria-hidden="true">
            <span className="pj-open-label">Open case study</span>
            <LuArrowUpRight />
          </span>
        </span>
        <span className="pj-cap">
          <span className="pj-name">{p.name}</span>
          {p.service && (
            <>
              <span className="sr-only">, </span>
              <span className="pj-service">{p.service}</span>
            </>
          )}
          {p.field && (
            <>
              <span className="sr-only">, </span>
              <span className="pj-field">{p.field}</span>
            </>
          )}
        </span>
      </Link>
    </div>
  );
}

/** List view: one row per project; a small image follows the row you're on. */
function IndexRow({ p, i }: { p: Project; i: number }) {
  const still = p.desktop ?? p.photo;
  const src = useShotSrc(still);
  return (
    <li className="pj-irow">
      <Link to={sitePath(`projects/${p.slug}`)} className="pj-ilink" viewTransition>
        <span className="pj-inum" aria-hidden="true">
          {String(i + 1).padStart(2, "0")}
        </span>
        <span className="pj-iname">{p.name}</span>
        <span className="sr-only">{p.service && `, ${p.service}`}</span>
        <span className="pj-iservice">{p.service}</span>
        <span className="sr-only">{p.field && `, ${p.field}`}</span>
        <span className="pj-ifield">{p.field}</span>
        <span className="sr-only">{p.year && `, ${p.year}`}</span>
        <span className="pj-iyear">{p.year}</span>
        <LuArrowUpRight className="pj-iarrow" aria-hidden="true" />
        {still && (
          <span className="pj-ipeek" aria-hidden="true" data-kind={p.desktop ? "site" : "photo"}>
            <img
              src={src}
              {...mediaImageProps(src, "280px")}
              alt=""
              width={still.width}
              height={still.height}
              loading="lazy"
              decoding="async"
            />
          </span>
        )}
      </Link>
    </li>
  );
}

/** A personal project: its screenshot, one line, and links to the site and code. */
function Earlier({ e }: { e: EarlierProject }) {
  const meta = [e.year, ...e.stack].filter(Boolean).join(" · ");
  return (
    <li className="pe-item">
      {e.image && (
        <a
          className="pe-shot"
          href={e.liveUrl ?? e.codeUrl}
          target="_blank"
          rel="noreferrer"
          tabIndex={-1}
          aria-hidden="true"
        >
          <img
            src={e.image}
            {...mediaImageProps(
              e.image,
              "(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw",
            )}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </a>
      )}
      <h3 className="pe-name" id={`pe-${e.id}`} tabIndex={-1}>
        {e.name}
        {e.inProgress && <span className="pe-now">In progress</span>}
      </h3>
      <p className="pe-line">{e.line}</p>
      <p className="pe-meta">{meta}</p>
      <p className="pe-links">
        {e.liveUrl && (
          <a href={e.liveUrl} target="_blank" rel="noreferrer">
            Visit site <LuArrowUpRight aria-hidden="true" />
            <span className="sr-only"> for {e.name} (opens in a new tab)</span>
          </a>
        )}
        {e.codeUrl && (
          <a href={e.codeUrl} target="_blank" rel="noreferrer">
            <LuCode aria-hidden="true" /> Code
            <span className="sr-only"> for {e.name} on GitHub (opens in a new tab)</span>
          </a>
        )}
      </p>
    </li>
  );
}

function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "images";
    } catch {
      return "images";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* Private mode: the choice just isn't kept. */
    }
  }, [view]);

  const change = (next: View) => {
    if (next === view) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const doc = document as typeof document & { startViewTransition?: (cb: () => void) => unknown };
    if (!calm && doc.startViewTransition) {
      doc.startViewTransition(() => flushSync(() => setView(next)));
    } else {
      setView(next);
    }
  };
  return [view, change];
}

export default function CodeWork() {
  const [view, setView] = useView();
  const earlier = useEarlierProjects();
  const { projects } = useClientProjects();
  const client = useShowMore(projects, STEP, "client");
  const personal = useShowMore(earlier, STEP, "personal");
  const clientBox = useRef<HTMLElement>(null);

  // After "Show more", focus goes to the first project it added.
  useFocusNew(client.focusTick, client.visible.length, () => {
    const p = client.focusIndex === null ? undefined : projects[client.focusIndex];
    const link = p
      ? clientBox.current?.querySelector<HTMLElement>(`a[href="${sitePath(`projects/${p.slug}`)}"]`)
      : null;
    link?.focus();
    return !!link;
  });
  useFocusNew(personal.focusTick, personal.visible.length, () => {
    const e = personal.focusIndex === null ? undefined : earlier[personal.focusIndex];
    const name = e ? document.getElementById(`pe-${e.id}`) : null;
    name?.focus();
    return !!name;
  });
  const numbered = client.visible.map((p, i) => ({ p, i }));
  const left = numbered.filter(({ i }) => i % 2 === 0);
  const right = numbered.filter(({ i }) => i % 2 === 1);

  return (
    <>
      <Helmet>
        <title>Projects · Illona Addae</title>
      </Helmet>

      <section className="wrap pj-top" aria-labelledby="w-title">
        <h1 id="w-title" className="pj-title">
          Things I&apos;ve built.
        </h1>
        <p className="pj-sub">
          Client projects first, each with the full story of how it was made. Then my personal
          projects.
        </p>
      </section>

      <section ref={clientBox} className="wrap pj-body" aria-label="All projects">
        <div className="pj-bar">
          <p className="pj-bar-note">
            Client projects <span className="pj-count">{projects.length}</span>
          </p>
          <div className="pj-view" role="group" aria-label="Show client projects as">
            <button
              type="button"
              aria-pressed={view === "images"}
              onClick={() => setView("images")}
            >
              <LuLayoutGrid aria-hidden="true" /> Images
            </button>
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              <LuRows3 aria-hidden="true" /> List
            </button>
          </div>
          <p className="sr-only" role="status">
            {view === "list" ? "Showing projects as a list" : "Showing projects as images"}
          </p>
        </div>

        {view === "images" ? (
          // One list for assistive tech; two columns on screen, the right
          // one dropped lower. The columns are generic boxes, not lists.
          <div className="pj-index" role="list" aria-label="Projects">
            <div className="pj-col" role="none">
              {left.map(({ p, i }) => (
                <Tile key={p.slug} p={p} i={i} />
              ))}
            </div>
            <div className="pj-col pj-col-low" role="none">
              {right.map(({ p, i }) => (
                <Tile key={p.slug} p={p} i={i} />
              ))}
            </div>
          </div>
        ) : (
          <ol className="pj-ilist">
            {numbered.map(({ p, i }) => (
              <IndexRow key={p.slug} p={p} i={i} />
            ))}
          </ol>
        )}
        {client.total > STEP && (
          <ShowMoreButton
            shown={client.visible.length}
            total={client.total}
            noun="client projects"
            onMore={client.more}
          />
        )}
      </section>

      <section className="wrap pj-earlier" aria-labelledby="w-earlier-title">
        <div className="pe-head">
          <h2 id="w-earlier-title" className="pe-title">
            Personal projects <span className="pe-count">{earlier.length}</span>
          </h2>
          <p className="pe-sub">Things I built on my own, each with a link to try it.</p>
        </div>
        <ul className="pe-grid">
          {personal.visible.map((e) => (
            <Earlier key={e.id} e={e} />
          ))}
        </ul>
        {personal.total > STEP && (
          <ShowMoreButton
            shown={personal.visible.length}
            total={personal.total}
            noun="personal projects"
            onMore={personal.more}
          />
        )}
      </section>
    </>
  );
}
