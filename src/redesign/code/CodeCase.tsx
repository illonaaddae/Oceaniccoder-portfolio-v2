import PageMeta from "../PageMeta";
import { CASES, PAGES, absoluteImage, pageTitle } from "../seo";
import { Link, useParams } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { isTodo, type Project, type Todo } from "../data";
import { useClientProjects } from "../projectsLive";
import { toBlocks, useCaseStory, type CaseStory } from "../caseStory";
import { featureLead } from "../featureLead";
import { LaptopShot, PhoneShot, RETURN_STATE, returnTo } from "../shared";
import CodeNotFound from "./CodeNotFound";
import { sitePath } from "../base";

/** Dashboard text as paragraphs, sub-headings and lists with a bold lead. */
function Prose({ source }: { source?: string }) {
  return (
    <div className="cs-prose">
      {toBlocks(source).map((b, i) => {
        if (b.kind === "h") return <h3 key={i}>{b.text}</h3>;
        if (b.kind === "p") return <p key={i}>{b.text}</p>;
        return (
          <ul key={i} className="cs-points">
            {b.items.map((item, j) => (
              <li key={j}>
                {item.lead && <strong>{item.lead}</strong>} {item.text}
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}

interface Chapter {
  id: string;
  title: string;
  content: ReactNode;
}

/** Words to show: not empty, and not a "to fill in" placeholder. */
const words = (value?: string | Todo): value is string =>
  !isTodo(value) && typeof value === "string" && value.trim() !== "";

/**
 * The chapters to show. A chapter the dashboard left empty is left out, and so
 * is one (or a built item) still marked to fill in, so visitors never see a
 * placeholder.
 */
export function buildChapters(project: Project, story?: CaseStory): Chapter[] {
  if (!story) {
    const built = project.built.filter(words);
    const chapters: (Chapter & { shown: boolean })[] = [
      {
        id: "problem",
        title: "The problem",
        shown: words(project.problem),
        content: <p className="cs-lead">{project.problem as string}</p>,
      },
      {
        id: "built",
        title: "What I built",
        shown: built.length > 0,
        content: (
          <ul className="cs-list">
            {built.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ),
      },
      {
        id: "changed",
        title: "What changed",
        shown: words(project.result),
        content: <p className="cs-lead">{project.result as string}</p>,
      },
    ];
    return chapters.filter((c) => c.shown).map(({ shown: _shown, ...c }) => c);
  }
  const has = (text?: string) => !!text?.trim();
  const chapters: (Chapter & { shown: boolean })[] = [
    {
      id: "problem",
      title: "The problem",
      shown: has(story.challenge),
      content: <Prose source={story.challenge} />,
    },
    {
      id: "built",
      shown: has(story.solution) || story.features.length > 0 || story.stack.length > 0,
      title: "What I built",
      content: (
        <>
          <Prose source={story.solution} />
          {story.features.length > 0 && (
            <div className="cs-features">
              <h3>
                What&apos;s in it{" "}
                <span className="cs-features-n" aria-hidden="true">
                  {story.features.length}
                </span>
                <span className="sr-only">, {story.features.length} features</span>
              </h3>
              {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics when list-style is none */}
              <ol role="list">
                {story.features.map((f, i) => {
                  const { lead, rest } = featureLead(f);
                  return (
                    <li key={f}>
                      <span className="cs-feat-n mono" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <p>
                        <span className="cs-feat-lead">{lead}</span>
                        {rest}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          {story.stack.length > 0 && (
            <div className="cs-stack">
              <h3>Built with</h3>
              <ul>
                {story.stack.map((t) => (
                  <li key={t} className="mono">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ),
    },
    {
      id: "changed",
      title: "What changed",
      shown: has(story.results),
      content: <Prose source={story.results} />,
    },
    {
      id: "learned",
      title: "What I learned",
      shown: has(story.lessons),
      content: <Prose source={story.lessons} />,
    },
  ];
  return chapters.filter((c) => c.shown).map(({ shown: _shown, ...c }) => c);
}

/** The chapter nearest the top of the screen, for the contents list. */
function useActiveChapter(count: number, key?: string) {
  const [active, setActive] = useState<string>("problem");
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>(".cs-chapter"));
    if (sections.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting);
        if (seen.length) setActive(seen[0].target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [count, key]);
  return active;
}

/** A project told in full: the problem, what was built, what changed, what it taught. */
export default function CodeCase() {
  const { slug } = useParams();
  const { projects, settled } = useClientProjects();
  const index = projects.findIndex((p) => p.slug === slug);
  const project = index >= 0 ? projects[index] : undefined;
  const story = useCaseStory(project?.slug, project?.liveId);
  const chapters = project ? buildChapters(project, story) : [];
  const active = useActiveChapter(chapters.length, project?.slug);
  // A project added in the dashboard is only known once the rows arrive.
  if (!project && !settled) return <div className="min-h-dvh" aria-busy="true" />;
  if (!project) return <CodeNotFound message="That project isn’t here." />;
  const next = projects[(index + 1) % projects.length];
  const nextStill = next.desktop ?? next.photo;

  return (
    <>
      <PageMeta
        title={pageTitle(project.name)}
        description={CASES[project.slug]?.description || project.line || PAGES.projects.description}
        path={`/projects/${project.slug}`}
        image={CASES[project.slug]?.image ?? absoluteImage(project.desktop?.src)}
      />

      <section className="wrap p-top" aria-labelledby="cs-title">
        {/* Back to the list as it was left: same count, same scroll position. */}
        <Link to={returnTo(sitePath("projects"))} state={RETURN_STATE} className="p-back">
          <span aria-hidden="true">←</span> All projects
        </Link>
        <h1 id="cs-title" className="p-title">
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
              Visit the site <span aria-hidden="true">↗</span>
            </a>
          )}
          {story?.repoUrl && (
            <a
              href={story.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="rd-btn rd-btn-secondary"
            >
              Code on GitHub <span aria-hidden="true">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          <Link to={sitePath("book")} className="rd-btn rd-btn-secondary">
            Need something like this? Book a call
          </Link>
        </div>
      </section>

      <section className="wrap cs-hero" aria-label="Screens">
        {project.desktop ? (
          <div className="cs-shots">
            <div className="cs-desktop" style={{ viewTransitionName: `shot-${project.slug}` }}>
              <LaptopShot
                shot={project.desktop}
                url={project.url}
                eager
                sizes="(min-width: 1024px) min(70vw, 940px), 70vw"
              />
            </div>
            {project.phone && (
              <div className="cs-phone">
                <PhoneShot shot={project.phone} eager sizes="(min-width: 1024px) 250px, 24vw" />
              </div>
            )}
          </div>
        ) : (
          project.photo && (
            <div className="cs-photo-wrap">
              <img
                style={{ viewTransitionName: `shot-${project.slug}` }}
                src={project.photo.src}
                {...mediaImageProps(project.photo.src, "min(100vw, 520px)")}
                alt={project.photo.alt}
                width={project.photo.width}
                height={project.photo.height}
                className="cs-photo"
              />
            </div>
          )
        )}
      </section>

      <section className="wrap cs-facts" aria-label="At a glance">
        <dl className="cs-facts-row">
          {story?.role && (
            <div>
              <dt className="mono muted">Role</dt>
              <dd>{story.role}</dd>
            </div>
          )}
          {story?.timeline && (
            <div>
              <dt className="mono muted">Timeline</dt>
              <dd>{story.timeline}</dd>
            </div>
          )}
          <div>
            <dt className="mono muted">Client</dt>
            <dd>{project.client}</dd>
          </div>
          {project.url && (
            <div>
              <dt className="mono muted">Site</dt>
              <dd className="cs-site">
                <a href={project.url} target="_blank" rel="noreferrer" className="link">
                  {project.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {project.status && <span className="status">{project.status}</span>}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {chapters.length > 0 && (
        <div className="wrap cs-body">
          <nav className="cs-toc" aria-label="On this page">
            <ol>
              {chapters.map((c, i) => (
                <li key={c.id}>
                  <a href={`#${c.id}`} aria-current={active === c.id ? "true" : undefined}>
                    <span className="mono">{String(i + 1).padStart(2, "0")}</span> {c.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="cs-story">
            {chapters.map((c, i) => (
              <section key={c.id} id={c.id} aria-labelledby={`${c.id}-h`} className="cs-chapter">
                <h2 id={`${c.id}-h`} className="cs-h2">
                  <span className="mono muted">{String(i + 1).padStart(2, "0")}</span> {c.title}
                </h2>
                {c.content}
              </section>
            ))}
          </article>
        </div>
      )}

      <Link to={sitePath(`projects/${next.slug}`)} className="cs-next">
        <span className="wrap cs-next-inner">
          <span className="mono muted">Next project</span>
          <span className="cs-next-name">
            {next.name} <span aria-hidden="true">→</span>
          </span>
          {nextStill && (
            <img
              src={nextStill.src}
              {...mediaImageProps(nextStill.src, "(min-width: 1024px) 380px, 100vw")}
              alt=""
              width={nextStill.width}
              height={nextStill.height}
              loading="lazy"
              className="cs-next-img"
              style={{ objectPosition: next.desktop ? "top" : "center" }}
            />
          )}
        </span>
      </Link>
    </>
  );
}
