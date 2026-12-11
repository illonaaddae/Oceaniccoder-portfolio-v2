import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { PERSON, PROJECTS, projectBySlug } from "../data";
import { EpisodeRow } from "./Episode";
import { lastWatched } from "./watch";

const BASE = "/new/series";

export default function SeriesHome() {
  const [returning, setReturning] = useState<string | null>(null);

  useEffect(() => setReturning(lastWatched()), []);

  const resume = returning ? projectBySlug(returning) : undefined;

  return (
    <>
      <Helmet>
        <title>Illona Addae, software engineer in Accra</title>
      </Helmet>

      {/* ---------- billboard ---------- */}
      <section className="s-billboard" aria-labelledby="s-title">
        <div className="s-reel">
          <img
            src={PERSON.photos.headshot}
            alt="Illona Addae, black and white studio portrait"
            width={895}
            height={1067}
            className="is-on is-portrait"
            style={{ objectPosition: "center 22%" }}
            fetchPriority="high"
          />
          <div className="s-scrim" />
        </div>

        <div className="wrap s-billboard-copy">
          <p className="s-meta mono">
            <span>Software engineer</span>
            <span>Accra</span>
            <span>{PERSON.facts.years}</span>
          </p>
          <h1 id="s-title" className="s-title">
            Illona
            <br />
            Addae
          </h1>
          <p className="s-logline">
            Booking, payments and dashboards for businesses in Ghana, and for Ghanaians abroad.
          </p>
          <div className="s-actions">
            <a href="#s-episodes" className="rd-btn rd-btn-primary">
              Episodes
            </a>
            <Link to={`${BASE}/book`} className="rd-btn rd-btn-secondary">
              Book a call
            </Link>
          </div>
        </div>
      </section>

      {/* ---------- previously on: returning visitors only ---------- */}
      {resume && (
        <section className="wrap s-previously" aria-label="Previously on">
          <span className="muted">Previously on</span>
          <Link to={`${BASE}/work/${resume.slug}`} className="arrow-link link">
            {resume.name}: pick up where you left off <span aria-hidden="true">→</span>
          </Link>
        </section>
      )}

      {/* ---------- episodes ---------- */}
      <section id="s-episodes" className="wrap s-episodes" aria-labelledby="s-ep-title">
        <div className="s-section-head">
          <h2 id="s-ep-title">Projects</h2>
          <span className="mono muted">{PROJECTS.length} episodes · 2026</span>
        </div>
        <ol className="s-episode-list">
          {PROJECTS.map((p, i) => (
            <li key={p.slug}>
              <EpisodeRow project={p} number={i + 1} />
            </li>
          ))}
        </ol>
        <Link to={`${BASE}/work`} className="arrow-link link s-all">
          All episodes and earlier seasons <span aria-hidden="true">→</span>
        </Link>
      </section>

      {/* ---------- the lead ---------- */}
      <section className="s-lead" aria-labelledby="s-lead-title">
        <div className="wrap s-lead-grid">
          <img
            src={PERSON.photos.profile}
            alt="Illona Addae seated, in a white shirt"
            width={896}
            height={736}
            loading="lazy"
            className="s-lead-photo"
          />
          <div>
            <p className="mono muted s-kicker">The lead</p>
            <h2 id="s-lead-title" className="s-lead-title">
              Software engineer, Accra.
            </h2>
            <p className="s-lead-body">
              My code takes trip deposits for a travel company in Ghana, and quote payments from
              Europe for an engineering firm in Kumasi. I studied at Accra Technical University,
              founded SLINT Tech, and have mentored more than 20 students.
            </p>
            <dl className="s-cast-facts">
              <div>
                <dt>Years building</dt>
                <dd>3+</dd>
              </div>
              <div>
                <dt>Students mentored</dt>
                <dd>20+</dd>
              </div>
              <div>
                <dt>Certifications</dt>
                <dd>11+</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* ---------- say hello ---------- */}
      <section className="wrap c-hello" aria-labelledby="s-hello-title">
        <h2 id="s-hello-title" className="c-hello-title">
          Say hello.
        </h2>
        <p className="muted c-hello-sub">
          I reply {PERSON.replyTime}. Running a business, or learning to code? Both are welcome.
        </p>
        <ul className="c-hello-pills">
          <li>
            <Link to={`${BASE}/book`} className="pill">
              Book a call
            </Link>
          </li>
          <li>
            <Link to={`${BASE}/hello?about=project`} className="pill">
              Send a project brief
            </Link>
          </li>
          <li>
            <a href={`mailto:${PERSON.email}`} className="pill">
              Email me
            </a>
          </li>
        </ul>
      </section>
    </>
  );
}
