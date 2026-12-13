import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { PROJECTS } from "../data";
import { LaptopShot, PhoneShot } from "../shared";
import { useRailEdges } from "./useRailEdges";
import { sitePath } from "../base";

/** "a, b and c" */
const joinList = (items: string[]) =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/**
 * Stage 1 picks: a rail of project tabs (Mobbin "her-picks 3") that switches
 * which project shows, and the project shown working in a laptop and a phone
 * frame side by side ("her-picks 4"). Beside it, one two-tone sentence
 * ("her-picks 9") and the two pill buttons, not a label/value sheet.
 */
export default function SelectedWork() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const rail = useRef<HTMLDivElement>(null);
  useRailEdges(rail);
  const project = PROJECTS[index];

  const onKey = (e: KeyboardEvent) => {
    const last = PROJECTS.length - 1;
    let next = index;
    if (e.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (e.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    setIndex(next);
    tabs.current[next]?.focus();
  };

  return (
    <section className="c-work" aria-labelledby="c-work-title">
      <div className="wrap">
        <div className="c-section-head">
          <h2 id="c-work-title">Projects</h2>
          <Link to={sitePath("projects")} className="arrow-link link">
            All projects <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div ref={rail} role="tablist" aria-label="Projects" className="c-rail" onKeyDown={onKey}>
          {PROJECTS.map((p, i) => (
            <button
              key={p.slug}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              type="button"
              id={`tab-${p.slug}`}
              aria-selected={i === index}
              aria-controls="c-work-panel"
              tabIndex={i === index ? 0 : -1}
              onClick={() => setIndex(i)}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div
          id="c-work-panel"
          role="tabpanel"
          aria-labelledby={`tab-${project.slug}`}
          className="c-work-panel"
          key={project.slug}
        >
          <div className="c-work-visual">
            {project.desktop ? (
              <>
                <div className="c-work-desktop">
                  <LaptopShot
                    shot={project.desktop}
                    url={project.url}
                    sizes="(min-width: 960px) 600px, 72vw"
                  />
                </div>
                {project.phone && (
                  <div className="c-work-phone">
                    <PhoneShot shot={project.phone} sizes="(min-width: 960px) 180px, 24vw" />
                  </div>
                )}
              </>
            ) : (
              project.photo && (
                <div className="c-work-photo">
                  <img
                    src={project.photo.src}
                    {...mediaImageProps(project.photo.src, "min(100vw, 420px)")}
                    alt={project.photo.alt}
                    width={project.photo.width}
                    height={project.photo.height}
                    loading="lazy"
                  />
                  <p className="todo">
                    <b>to fill in</b>
                    <span>Screens from the live site once it loads again</span>
                  </p>
                </div>
              )
            )}
          </div>

          <div className="c-work-info">
            <p className="c-work-statement">
              {project.name}. <span className="muted">{project.line}</span>
            </p>
            <p className="c-work-meta">
              {project.status && <span className="status">{project.status}</span>}
              <span>Since {project.year}</span>
              <span>{project.service}</span>
            </p>
            <p className="c-work-stack muted">Built with {joinList(project.stack)}.</p>
            <div className="c-work-actions">
              <Link to={sitePath(`projects/${project.slug}`)} className="rd-btn rd-btn-primary">
                How it was built <span aria-hidden="true">→</span>
              </Link>
              {project.url && (
                <a
                  href={project.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rd-btn rd-btn-secondary"
                >
                  Visit the site <span aria-hidden="true">↗</span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
