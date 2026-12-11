import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Link, Navigate, useParams } from "react-router-dom";
import { PROJECTS, isTodo, nextProject, projectBySlug } from "../data";
import { BrowserShot, PhoneShot, TextOrTodo, TodoNote } from "../shared";
import { episodeImage } from "./Episode";
import { markWatched } from "./watch";

const BASE = "/new/series";

/** One project as an episode: cold open, the build, the end card, up next. */
export default function SeriesCase() {
  const { slug } = useParams();
  const project = projectBySlug(slug);

  useEffect(() => {
    if (project) markWatched(project.slug);
  }, [project]);

  if (!project) return <Navigate to={`${BASE}/work`} replace />;
  const number = PROJECTS.indexOf(project) + 1;
  const next = nextProject(project.slug);
  const nextStill = episodeImage(next);

  return (
    <>
      <Helmet>
        <title>{`${project.name} · Episode ${number} · Illona Addae`}</title>
      </Helmet>

      <section className="ep-hero" aria-labelledby="ep-title">
        <div className="wrap ep-hero-grid">
          <div className="ep-hero-text">
            <p className="mono muted">
              <Link to={`${BASE}/work`} className="p-crumb-link">
                Episodes
              </Link>{" "}
              · Episode {number} · {project.year}
            </p>
            <h1 id="ep-title" className="p-title">
              {project.name}
            </h1>
            <p className="p-sub">{project.line}</p>
            <div className="p-actions">
              {project.url && (
                <a
                  href={project.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rd-btn rd-btn-primary"
                >
                  Watch it live <span aria-hidden="true">↗</span>
                </a>
              )}
              <Link to={`${BASE}/book`} className="rd-btn rd-btn-secondary">
                Book a call about yours
              </Link>
            </div>
          </div>
          <div className="ep-stage">
            {project.desktop ? (
              <>
                <BrowserShot shot={project.desktop} url={project.url} eager />
                {project.phone && (
                  <div className="ep-phone">
                    <PhoneShot shot={project.phone} eager />
                  </div>
                )}
              </>
            ) : (
              project.photo && (
                <img
                  src={project.photo.src}
                  alt={project.photo.alt}
                  width={project.photo.width}
                  height={project.photo.height}
                  className="ep-photo"
                />
              )
            )}
          </div>
        </div>
      </section>

      <dl className="wrap ep-facts">
        <div>
          <dt>Client</dt>
          <dd>{project.client}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{project.year}</dd>
        </div>
        <div>
          <dt>Built with</dt>
          <dd className="mono">{project.stack.join(" · ")}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{project.status ? <span className="status">{project.status}</span> : "—"}</dd>
        </div>
      </dl>

      <div className="wrap ep-acts">
        <section className="ep-act" aria-labelledby="ep-cold">
          <p className="mono muted">Act one</p>
          <h2 id="ep-cold">Cold open</h2>
          <p className="ep-act-body">
            <TextOrTodo value={project.problem} />
          </p>
        </section>

        <section className="ep-act" aria-labelledby="ep-build">
          <p className="mono muted">Act two</p>
          <h2 id="ep-build">The build</h2>
          <ol className="ep-beats">
            {project.built.map((item, i) => (
              <li key={i}>
                <span className="mono muted ep-beat-n">{String(i + 1).padStart(2, "0")}</span>
                <span>{isTodo(item) ? <TodoNote value={item} /> : item}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="ep-act" aria-labelledby="ep-end">
          <p className="mono muted">Act three</p>
          <h2 id="ep-end">End card</h2>
          <p className="ep-act-body">
            <TextOrTodo value={project.result} />
          </p>
          <p className="ep-quote">
            <TodoNote value={{ todo: "A line from the client, if they're happy to be quoted" }} />
          </p>
        </section>
      </div>

      <section className="wrap ep-next" aria-labelledby="ep-next-title">
        <p className="mono muted" id="ep-next-title">
          Up next
        </p>
        <Link to={`${BASE}/work/${next.slug}`} className="ep-next-card">
          {nextStill && (
            <img
              src={nextStill.src}
              alt=""
              width={nextStill.width}
              height={nextStill.height}
              loading="lazy"
              style={{ objectPosition: next.desktop ? "top" : "center" }}
            />
          )}
          <span className="ep-next-text">
            <span className="mono">Episode {PROJECTS.indexOf(next) + 1}</span>
            <span className="ep-next-name">{next.name}</span>
            <span className="muted">{next.line}</span>
          </span>
        </Link>
      </section>
    </>
  );
}
