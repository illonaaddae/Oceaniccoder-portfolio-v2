import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { EARLIER, PROJECTS } from "../data";
import { TodoNote } from "../shared";
import { episodeImage } from "./Episode";

const BASE = "/new/series";

export default function SeriesWork() {
  return (
    <>
      <Helmet>
        <title>Episodes · Illona Addae</title>
      </Helmet>

      <section className="wrap p-top" aria-labelledby="se-title">
        <p className="mono muted p-crumb">Projects · 2026</p>
        <h1 id="se-title" className="p-title">
          Episodes
        </h1>
        <p className="p-sub muted">
          Each episode is one business: what they needed, what I built, and how it runs now.
        </p>
      </section>

      <section className="wrap" aria-label="Projects">
        <ol className="se-grid">
          {PROJECTS.map((p, i) => {
            const still = episodeImage(p);
            return (
              <li key={p.slug}>
                <Link to={`${BASE}/work/${p.slug}`} className="se-card">
                  <span className="se-still">
                    {still && (
                      <img
                        src={still.src}
                        alt=""
                        width={still.width}
                        height={still.height}
                        loading={i === 0 ? "eager" : "lazy"}
                        style={{ objectPosition: p.desktop ? "top" : "center" }}
                      />
                    )}
                    <span className="se-ep mono">Episode {i + 1}</span>
                  </span>
                  <span className="se-name">{p.name}</span>
                  <span className="se-line muted">{p.line}</span>
                  {p.status && <span className="status">{p.status}</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="wrap w-earlier" aria-labelledby="se-earlier">
        <h2 id="se-earlier" className="w-earlier-title">
          Earlier seasons
        </h2>
        <p className="muted">What I built while learning.</p>
        <ul className="w-earlier-list mono">
          {EARLIER.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <TodoNote value={{ todo: "Keep this list? If yes: a link and one line for each" }} />
      </section>
    </>
  );
}
