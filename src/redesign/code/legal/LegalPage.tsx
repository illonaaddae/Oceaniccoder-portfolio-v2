import { useEffect, useRef, useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { LuArrowRight } from "react-icons/lu";
import { CONTACT_EMAIL, type LegalSection, type LegalUi } from "@/components/legal/legalUi";

/**
 * The reading layout for the two legal pages. Restyle only: the wording comes
 * from the shared content files the live pages also render. A numbered
 * contents list stays beside the text on wide screens and folds into a
 * disclosure on phones.
 */

const two = (n: number) => String(n).padStart(2, "0");

/** The redesign's look for the shared legal wording. Built once per page. */
export function redesignLegalUi(sections: LegalSection[]): LegalUi {
  const numberOf = (id: string) => two(sections.findIndex((s) => s.id === id) + 1);
  return {
    Section: ({ id, title, children }) => (
      <section aria-labelledby={id} className="lg-sec">
        <h2 id={id} className="lg-h2">
          <span className="lg-num" aria-hidden="true">
            {numberOf(id)}
          </span>
          {title}
        </h2>
        {children}
      </section>
    ),
    SubHeading: ({ children }) => <h3 className="lg-h3">{children}</h3>,
    List: ({ children }) => <ul className="lg-list">{children}</ul>,
    Strong: ({ children }) => <strong>{children}</strong>,
    EmailLink: () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>,
    // The date sits under the title instead.
    Updated: () => null,
  };
}

/** Which section is being read: the last heading above the top third of the screen. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0] ?? "");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const headings = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) seen.add(entry.target.id);
          else if (entry.boundingClientRect.top > 0) seen.delete(entry.target.id);
        }
        const current = [...ids].reverse().find((id) => seen.has(id));
        if (current) setActive(current);
      },
      { rootMargin: "0px 0px -66% 0px" },
    );
    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

function Contents({
  sections,
  active,
  onPick,
}: {
  sections: LegalSection[];
  active: string;
  onPick?: () => void;
}) {
  return (
    <ol className="lg-toc-list">
      {sections.map((s, i) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            aria-current={s.id === active ? "location" : undefined}
            onClick={onPick}
          >
            <span className="lg-num" aria-hidden="true">
              {two(i + 1)}
            </span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

type Props = {
  title: string;
  docTitle: string;
  description: string;
  lead: string;
  updated: string;
  updatedIso: string;
  sections: LegalSection[];
  also: { to: string; label: string };
  children: ReactNode;
};

export default function LegalPage({
  title,
  docTitle,
  description,
  lead,
  updated,
  updatedIso,
  sections,
  also,
  children,
}: Props) {
  const [ids] = useState(() => sections.map((s) => s.id));
  const active = useActiveSection(ids);
  // eslint-disable-next-line no-undef -- a DOM type; TypeScript checks it
  const phoneContents = useRef<HTMLDetailsElement>(null);

  // Links like /privacy#forms: the text renders with the page, so scroll once it is there.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <section className="wrap p-top lg">
      <Helmet>
        <title>{docTitle}</title>
        <meta name="description" content={description} />
      </Helmet>

      <header className="lg-head">
        <h1 className="lg-title">{title}</h1>
        <p className="lg-lead">{lead}</p>
        <p className="lg-updated">
          Last updated <time dateTime={updatedIso}>{updated}</time>
        </p>
      </header>

      <div className="lg-body">
        <nav className="lg-toc" aria-labelledby="lg-toc-label">
          <p className="lg-toc-label" id="lg-toc-label">
            On this page
          </p>
          <Contents sections={sections} active={active} />
        </nav>

        <details className="lg-toc-m" ref={phoneContents}>
          <summary>
            On this page
            <span className="lg-toc-count">{sections.length} sections</span>
          </summary>
          <nav aria-label="On this page">
            <Contents
              sections={sections}
              active={active}
              onPick={() => phoneContents.current?.removeAttribute("open")}
            />
          </nav>
        </details>

        <article className="lg-text">{children}</article>
      </div>

      <Link className="lg-also" to={also.to}>
        <span className="lg-also-kicker">Also read</span>
        <span className="lg-also-title">
          {also.label}
          <LuArrowRight aria-hidden="true" />
        </span>
      </Link>
    </section>
  );
}
