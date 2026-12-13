import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useLocation } from "react-router-dom";
import { LuArrowRight } from "react-icons/lu";
import { getBlogPosts } from "@/services/api";
import { useClientProjects } from "../projectsLive";
import { rankPlaces, requestedPath, type Place, type Ranked } from "./notfound/nearest";
import "./notfound.css";
import { sitePath } from "../base";

const PAGES: Place[] = [
  { to: sitePath(), label: "Home", kind: "Page", keys: ["home", "index", "start"] },
  {
    to: sitePath("projects"),
    label: "Projects",
    kind: "Page",
    keys: ["projects", "work", "portfolio", "case studies"],
  },
  { to: sitePath("about"), label: "About", kind: "Page", keys: ["about", "cv", "resume", "me"] },
  {
    to: sitePath("blog"),
    label: "Blog",
    kind: "Page",
    keys: ["blog", "writing", "posts", "articles"],
  },
  { to: sitePath("hello"), label: "Say hello", kind: "Page", keys: ["hello", "contact", "email"] },
  { to: sitePath("book"), label: "Book a call", kind: "Page", keys: ["book", "call", "meeting"] },
  { to: sitePath("brief"), label: "Project brief", kind: "Page", keys: ["brief", "hire", "quote"] },
];

/** Posts are fetched only when someone lands here; projects come from the shared hook. */
function usePlaces(): { places: Place[]; ready: boolean } {
  const { projects, settled } = useClientProjects();
  const [posts, setPosts] = useState<Place[] | null>(null);

  useEffect(() => {
    let alive = true;
    getBlogPosts()
      .then((rows) => {
        if (!alive) return;
        setPosts(
          rows
            .filter((p) => p.slug && p.title)
            .map((p) => ({
              to: sitePath(`blog/${p.slug}`),
              label: p.title,
              kind: "Post" as const,
              keys: [p.slug, p.title],
            })),
        );
      })
      .catch(() => {
        if (alive) setPosts([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const places = useMemo(
    () => [
      ...PAGES,
      ...projects.map((p) => ({
        to: sitePath(`projects/${p.slug}`),
        label: p.name,
        kind: "Project" as const,
        keys: [p.slug, p.name],
      })),
      ...(posts ?? []),
    ],
    [projects, posts],
  );
  return { places, ready: settled && posts !== null };
}

const SWEEP_SECONDS = 6;
const GOLDEN = 137.508;

/** Closest matches sit near the centre; each blip lights up as the sweep passes it. */
function Sonar({ ranked }: { ranked: Ranked[] }) {
  return (
    <div className="cn-sonar" aria-hidden="true">
      <span className="cn-ring" style={{ inset: "0%" }} />
      <span className="cn-ring" style={{ inset: "17%" }} />
      <span className="cn-ring" style={{ inset: "34%" }} />
      <span className="cn-axis cn-axis-x" />
      <span className="cn-axis cn-axis-y" />
      <span className="cn-sweep" style={{ animationDuration: `${SWEEP_SECONDS}s` }} />
      <span className="cn-centre" />
      {ranked.map(({ place, score }, i) => {
        const angle = (40 + i * GOLDEN) % 360;
        const r = 0.24 + (1 - score) * 0.6;
        const rad = (angle * Math.PI) / 180;
        const x = 50 + Math.sin(rad) * r * 50;
        const y = 50 - Math.cos(rad) * r * 50;
        return (
          <Link
            key={place.to}
            to={place.to}
            tabIndex={-1}
            className={x >= 50 ? "cn-blip" : "cn-blip cn-blip-left"}
            style={{
              left: `${x}%`,
              top: `${y}%`,
              animationDelay: `${(angle / 360) * SWEEP_SECONDS}s`,
              animationDuration: `${SWEEP_SECONDS}s`,
            }}
          >
            <span className="cn-dot" />
            <span className="cn-blip-label">{place.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * The 404: reads the address the visitor typed and sweeps the site for the
 * closest real pages, projects and posts.
 */
export default function CodeNotFound({ message }: { message?: string }) {
  const { pathname } = useLocation();
  const asked = requestedPath(pathname);
  const { places, ready } = usePlaces();
  const ranked = useMemo(() => rankPlaces(asked, places, 5), [asked, places]);
  const found = ranked.some((r) => r.score >= 0.35);

  return (
    <section className="wrap p-top cn-page" aria-labelledby="cn-title">
      <Helmet>
        <title>Not found · Illona Addae</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <div className="cn-grid">
        <div className="cn-copy">
          <p className="cn-code mono">404</p>
          <h1 id="cn-title" className="cn-title">
            {message ?? "Nothing lives at this address."}
          </h1>
          {asked && (
            <p className="cn-asked">
              You asked for <code className="mono">/{asked}</code>
            </p>
          )}

          <h2 className="cn-list-title">
            {found ? "Closest to it on this site" : "Good places to start"}
          </h2>
          <ol className="cn-list" aria-busy={!ready}>
            {ranked.map(({ place }) => (
              <li key={place.to}>
                <Link to={place.to} className="cn-row">
                  <span className="cn-kind mono">{place.kind}</span>
                  <span className="cn-label">{place.label}</span>
                  <LuArrowRight aria-hidden="true" className="cn-go" />
                </Link>
              </li>
            ))}
          </ol>
        </div>

        <Sonar ranked={ranked} />
      </div>
    </section>
  );
}
