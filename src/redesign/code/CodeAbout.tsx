import { Helmet } from "react-helmet-async";
import { groupCareer } from "./about/career";
import { useEffect, useId, useRef, useState, type ComponentRef, type CSSProperties } from "react";
import type { Education, Journey } from "@/types";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { PERSON } from "../data";
import { useAboutLive } from "../aboutLive";
import { KindWordsSection, useKindWords } from "./KindWords";
import { useInView } from "../shared";
import Certificates from "./Certificates";
import AboutOpening from "./AboutOpening";

/**
 * About: a short hello and a bio to copy (after michellescomputer.com/about),
 * then Career and Education as two separate lists straight from the dashboard
 * (Career Journey and Education tabs), laid out after Webflow Careers and
 * Varsity on Mobbin: a big label on the left, quiet rows on the right.
 */

function bioText(mentored: number) {
  return (
    `Illona Addae is a software and AI engineer based in Accra, Ghana, and the founder and ` +
    `executive director of SLINT Tech, a youth-led organisation that helps young Africans learn, ` +
    `build and give back. She is a software engineer at AmaliTech, ` +
    `where she completed the AWS re/Start programme and became an AWS Certified Cloud ` +
    `Practitioner. She graduated from Accra Technical University with a Higher National Diploma ` +
    `in Computer Science with First Class Honours, is now studying there for a BTech, and is ` +
    `studying for a BSc in Applied Artificial Intelligence at IU International University of ` +
    `Applied Sciences. She has mentored more than ${mentored} students.`
  );
}

function CopyBio({ text }: { text: string }) {
  const [status, setStatus] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Bio copied");
    } catch {
      setStatus("Couldn’t copy. Select the text instead.");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(""), 2400);
  };

  return (
    <>
      <button type="button" className="rd-btn rd-btn-primary" onClick={copy}>
        Copy bio
      </button>
      <span className="ab-status mono muted" role="status">
        {status}
      </span>
    </>
  );
}

const isNow = (period: string) => /present|now/i.test(period);
/** Dashboard text uses "N/A" for empty fields. */
const real = (v?: string | null) => {
  const t = v?.trim();
  return t && !/n\/a/i.test(t) ? t : undefined;
};

/** One role: the line is always visible, the details open on request. Inside
 *  a company group the company is already named above, so the row drops it. */
function CareerRow({ job, grouped = false }: { job: Journey; grouped?: boolean }) {
  const Heading = grouped ? "h4" : "h3";
  const [open, setOpen] = useState(false);
  const id = useId();
  // The dashboard wraps lines mid-sentence; rejoin, then show one sentence per line.
  const lines = (job.description ?? "")
    .replace(/\s*\n\s*/g, " ")
    .split(/(?<=\.)\s+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const points = job.achievements?.filter(Boolean) ?? [];
  const hasMore = lines.length > 0 || points.length > 0;

  const head = (
    <>
      <span className="ab-row-when">{job.period.replace(/\s+-\s+/g, " – ")}</span>
      <span className="ab-row-main">
        <span className="ab-row-title">
          {job.role}
          {isNow(job.period) && (
            <span className="ab-now mono">
              <span aria-hidden="true" /> Now
            </span>
          )}
        </span>
        {!grouped && (
          <span className="ab-row-meta">
            {job.company}
            {job.location ? ` · ${job.location}` : ""}
          </span>
        )}
      </span>
    </>
  );

  return (
    <li
      className="ab-row"
      data-open={open || undefined}
      data-now={(grouped && isNow(job.period)) || undefined}
    >
      {grouped && <span className="ab-node" aria-hidden="true" />}
      <Heading className="ab-row-h">
        {hasMore ? (
          <button
            type="button"
            className="ab-row-btn"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
          >
            {head}
            <span className="ct-plus" aria-hidden="true" />
          </button>
        ) : (
          <span className="ab-row-btn">{head}</span>
        )}
      </Heading>
      {hasMore && (
        <div id={id} className="ab-more" inert={!open || undefined}>
          <div className="ab-more-in">
            {lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {points.length > 0 && (
              <ul className="ab-points">
                {points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

const ends = (period: string) => period.split(/\s+[–-]\s+/).map((t) => t.trim());

/** A company with more than one role: its name once, the roles along a rail. */
function CompanyBlock({ jobs }: { jobs: Journey[] }) {
  const newest = jobs[0];
  const oldest = jobs[jobs.length - 1];
  const span = `${ends(oldest.period)[0]} – ${ends(newest.period)[1] ?? ends(newest.period)[0]}`;
  return (
    <li className="ab-co">
      <div className="ab-co-head">
        <h3 className="ab-co-name">{newest.company}</h3>
        <p className="ab-co-meta">
          {[newest.location, span, `${jobs.length} roles`].filter(Boolean).join(" · ")}
        </p>
      </div>
      <ol className="ab-co-roles">
        {jobs.map((job) => (
          <CareerRow key={job.$id || job.role} job={job} grouped />
        ))}
      </ol>
    </li>
  );
}

/** Focus areas from the dashboard description ("Specializing in A, B and C."). */
function focusAreas(description?: string | null) {
  const d = description?.trim();
  if (!d) return [];
  const m =
    d.match(/focusing on\s+(.+?)(?:,\s*with\b|\.\s*$|$)/i) ||
    d.match(/speciali[sz](?:ing|ed)\s+in\s+(.+?)(?:,\s*(?:with|focusing)\b|\.\s*$|$)/i);
  if (!m) return [];
  return m[1]
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** "B.Sc. Applied AI - 180 ECTS - en" -> field "Applied AI", extras ["180 ECTS"]. */
function splitField(field?: string | null) {
  const parts = (field ?? "").split(/\s+-\s+/).map((t) => t.trim());
  const main = (parts[0] ?? "").replace(/^(?:B\.?\s?Sc|M\.?\s?Sc|BTech|HND)\.?\s+/i, "");
  const extras = parts.slice(1).filter((t) => t && !/^[a-z]{2}$/i.test(t));
  return { main, extras };
}

interface School {
  key: string;
  name: string;
  logo?: string;
  initials: string;
  location?: string;
  latest: string;
  programmes: Education[];
}

/** One block per school, newest school first, newest programme first. */
function bySchool(list: Education[]): School[] {
  const map = new Map<string, School>();
  for (const edu of list) {
    const key = edu.institution.trim().toLowerCase();
    const start = edu.startDate ?? "";
    const school = map.get(key) ?? {
      key,
      name: edu.institution.trim(),
      logo: edu.universityLogo || edu.logo || undefined,
      initials:
        edu.initials ||
        edu.institution
          .split(/\s+/)
          .filter((w) => /^[A-Z]/.test(w))
          .map((w) => w[0])
          .join("")
          .slice(0, 4),
      location: edu.location ?? undefined,
      latest: start,
      programmes: [],
    };
    school.programmes.push(edu);
    if (start > school.latest) school.latest = start;
    map.set(key, school);
  }
  const schools = [...map.values()];
  for (const s of schools) {
    s.programmes.sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""));
  }
  return schools.sort((a, b) => b.latest.localeCompare(a.latest));
}

function Crest({ school }: { school: School }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="ed-crest" aria-hidden="true">
      {school.logo && !failed ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- load fallback, not a user interaction
        <img
          src={school.logo}
          {...mediaImageProps(school.logo, "50px")}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{school.initials}</span>
      )}
    </span>
  );
}

function Programme({ edu }: { edu: Education }) {
  const honours =
    real(edu.achievement) ?? real(edu.classHonours === "In Progress" ? "" : edu.classHonours);
  const gpa = real(edu.gpa);
  const [score, scale] = gpa ? gpa.split("/").map((t) => t.trim()) : [];
  // How far along the scale the GPA sits, for the thin meter under it.
  const ratio = Number(score) / Number(scale);
  const share = ratio > 0 && ratio <= 1 ? ratio : undefined;
  const { ref, inView } = useInView<ComponentRef<"dl">>(0.6);
  const { main, extras } = splitField(edu.field);
  const focus = focusAreas(edu.description);
  const degree = edu.degree.trim();
  const period = edu.period?.replace(/\s+-\s+/g, " – ");

  return (
    <li className="ed-prog" data-live={edu.isOngoing || undefined}>
      <span className="ed-node" aria-hidden="true" />
      <div className="ed-prog-main">
        <p className="ed-when">
          {period}
          {edu.isOngoing && (
            <span className="ed-live">
              <span aria-hidden="true" /> In progress
            </span>
          )}
        </p>
        <h4 className="ed-title">
          {degree}
          {main && <span className="ed-field"> in {main}</span>}
        </h4>
        {extras.length > 0 && <p className="ed-extras">{extras.join(" · ")}</p>}
        {focus.length > 1 ? (
          <ul className="ed-focus" aria-label="Focus areas">
            {focus.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : (
          edu.description && <p className="ed-desc">{edu.description.trim()}</p>
        )}
      </div>
      {(honours || score) && (
        <dl className="ed-result" ref={ref} data-in={inView || undefined}>
          {score && (
            <div className="ed-gpa">
              <dt>GPA</dt>
              <dd>
                <span className="ed-score">{score}</span>
                {scale && <span className="ed-scale">out of {scale}</span>}
              </dd>
              {share !== undefined && (
                <dd className="ed-meter" aria-hidden="true">
                  <span style={{ "--share": share } as CSSProperties} />
                </dd>
              )}
            </div>
          )}
          {honours && (
            <div className="ed-honours">
              <dt className="sr-only">Honours</dt>
              <dd>{honours}</dd>
            </div>
          )}
        </dl>
      )}
    </li>
  );
}

function SchoolBlock({ school }: { school: School }) {
  return (
    <li className="ed-school">
      <div className="ed-school-head">
        <Crest school={school} />
        <div>
          <h3 className="ed-school-name">{school.name}</h3>
          {school.location && <p className="ed-school-place">{school.location}</p>}
        </div>
      </div>
      <ol className="ed-progs">
        {school.programmes.map((edu) => (
          <Programme key={edu.$id} edu={edu} />
        ))}
      </ol>
    </li>
  );
}

export default function CodeAbout() {
  const live = useAboutLive();
  const kindWords = useKindWords();
  const bio = bioText(live.studentsMentored);

  return (
    <>
      <Helmet>
        <title>{`About · ${PERSON.name}`}</title>
      </Helmet>

      <AboutOpening />

      {/* Hello: her name, large, with one grey line (metic.) */}
      <section className="wrap p-top ab-hello" aria-labelledby="a-title">
        <div className="ab-head">
          <h1 id="a-title" className="ab-name">
            Illona Addae
            <span className="ab-dot" aria-hidden="true">
              .
            </span>
          </h1>
          <p className="ab-sum">
            Software and AI engineer in Accra, Ghana. Founder of SLINT Tech, and a mentor to the
            next generation of African innovators.
          </p>
        </div>

        <div className="ab-intro">
          <figure className="ab-portrait">
            <img
              src={PERSON.photos.headshot}
              {...mediaImageProps(PERSON.photos.headshot, "(min-width: 960px) 470px, 100vw")}
              alt="Illona Addae"
              fetchPriority="high"
            />
          </figure>

          <div className="ab-words">
            <p>
              At Accra Technical University I found technology: a language I could build, solve and
              empower with. From my first real project to leading teams and mentoring peers, I
              realised I wasn&rsquo;t just coding, I was creating impact. That became SLINT Tech, a
              youth-led organisation I founded to empower the next generation of African innovators.
            </p>
            <p>
              Today I&rsquo;m a software engineer at AmaliTech, and I&rsquo;m studying Applied
              Artificial Intelligence.
            </p>
            <p>
              Under my brand, Oceaniccoder, I work as a developer, designer and leader. Whether
              I&rsquo;m writing code, designing an experience or helping someone new to tech, I
              build with empathy, intention and vision. One project, one person, one purpose at a
              time.
            </p>
            <p className="ab-sign mono">Illona Addae, founder of SLINT Tech.</p>

            <dl className="ab-facts">
              <div>
                <dt>Based in</dt>
                <dd>Accra, Ghana</dd>
              </div>
              <div>
                <dt>Building for</dt>
                <dd>{live.yearsExperience}+ years</dd>
              </div>
              <div>
                <dt>Mentored</dt>
                <dd>{live.studentsMentored}+ students</dd>
              </div>
              <div>
                <dt>Tech talks</dt>
                <dd>{live.techTalks}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Bio, for anyone introducing her */}
      <section className="ab-bio" aria-labelledby="ab-bio-title">
        <div className="wrap ab-split">
          <h2 id="ab-bio-title" className="ab-h2">
            Bio
          </h2>
          <div>
            <p className="ab-bio-text">{bio}</p>
            <div className="ab-bio-actions">
              <CopyBio text={bio} />
              <a
                className="rd-btn rd-btn-secondary"
                href={live.resumeUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Download CV
                <span className="sr-only"> (PDF, opens in a new tab)</span>
              </a>
              <a
                className="rd-btn rd-btn-secondary"
                href={PERSON.photos.headshot}
                target="_blank"
                rel="noreferrer"
              >
                Headshot <span aria-hidden="true">↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Career */}
      <section className="wrap ab-section ab-split" aria-labelledby="ab-career-title">
        <header>
          <h2 id="ab-career-title" className="ab-h2">
            Career
          </h2>
          <p className="ab-count mono muted">{live.career.length} roles</p>
        </header>
        <ol className="ab-rows">
          {groupCareer(live.career).map((jobs) =>
            jobs.length > 1 ? (
              <CompanyBlock key={jobs[0].$id || jobs[0].company} jobs={jobs} />
            ) : (
              <CareerRow key={jobs[0].$id || jobs[0].company} job={jobs[0]} />
            ),
          )}
        </ol>
      </section>

      {/* Education */}
      <section className="wrap ab-section ab-split" aria-labelledby="ab-edu-title">
        <header>
          <h2 id="ab-edu-title" className="ab-h2">
            Education
          </h2>
          <p className="ab-count mono muted">{live.education.length} programmes</p>
        </header>
        <ol className="ed-schools">
          {bySchool(live.education).map((school) => (
            <SchoolBlock key={school.key} school={school} />
          ))}
        </ol>
      </section>

      <Certificates />

      {/* Kind words: only the ones she has approved; nothing until there is one. */}
      <KindWordsSection items={kindWords} />
    </>
  );
}
