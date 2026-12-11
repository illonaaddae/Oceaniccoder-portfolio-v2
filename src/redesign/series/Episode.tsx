import { Link } from "react-router-dom";
import type { Project } from "../data";

const BASE = "/new/series";

export function episodeImage(p: Project) {
  return p.desktop ?? p.photo;
}

/** One row in the episode list: number, still, title and synopsis. */
export function EpisodeRow({ project, number }: { project: Project; number: number }) {
  const still = episodeImage(project);
  return (
    <Link to={`${BASE}/work/${project.slug}`} className="s-episode">
      <span className="s-ep-num" aria-hidden="true">
        {number}
      </span>
      <span className="s-ep-still">
        {still && (
          <img
            src={still.src}
            alt=""
            width={still.width}
            height={still.height}
            loading="lazy"
            style={{ objectPosition: project.desktop ? "top" : "center" }}
          />
        )}
        <span className="s-ep-play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
          </svg>
        </span>
      </span>
      <span className="s-ep-text">
        <span className="s-ep-title">
          <span className="sr-only">Episode {number}: </span>
          {project.name}
        </span>
        <span className="s-ep-line">{project.line}</span>
        <span className="s-ep-meta mono">
          {project.status && <span className="status">{project.status}</span>}
          <span>{project.stack.slice(0, 3).join(" · ")}</span>
        </span>
      </span>
    </Link>
  );
}
