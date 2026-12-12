/**
 * What the chat assistant may say about Illona, built from the same data the
 * site shows. Pure: no browser APIs, no hooks, so a Node script can call it.
 * Mirrors the site's filters (no draft projects, no skill percentages, no
 * freelance row, no family fact) so the assistant never knows more than a visitor.
 */
import caseStudies from "../caseStudies.json";
import { PERSON, PROJECTS, type Cert, type Project } from "../data";
import { groupSkills, type SkillRow } from "../code/home/skillsData";
import { EARLIER_SNAPSHOT } from "../earlierLive";
import { hiddenHandBuilt, liveClientProjects, mergeEarlier, type LiveRow } from "../projectsLive";

export interface KnowledgePage {
  id: string;
  kind: "case study" | "page";
  label: string;
  path: string;
}

export interface Knowledge {
  generatedAt: string;
  profile: { name: string; role: string; employer: string; city: string; facts: string[] };
  contact: { email: string; github: string; linkedin: string };
  skills: { category: string; names: string[] }[];
  projects: {
    name: string;
    client: string;
    line: string;
    kind: string;
    stack: string[];
    page?: string;
  }[];
  /** Her own projects (Personal projects on the Projects page), cited by that page. */
  personalProjects: {
    name: string;
    line: string;
    year?: string;
    stack: string[];
    page: "projects";
  }[];
  caseStudies: {
    page: string;
    name: string;
    role: string;
    summary: string;
    features: string[];
    stack: string[];
    challenge: string;
    solution: string;
    results: string[];
    lessons: string[];
  }[];
  certifications: { title: string; issuer: string; date: string }[];
  career: { role: string; company: string; period: string; description: string }[];
  education: { school: string; course: string; period: string }[];
  pages: KnowledgePage[];
}

export interface KnowledgeSource {
  /** The dashboard's project rows; null when they couldn't be loaded. */
  liveRows: LiveRow[] | null;
  certs: Cert[];
  skills: SkillRow[];
  journey: Record<string, unknown>[];
  education: Record<string, unknown>[];
  now: Date;
}

interface CaseStudyJson {
  role: string;
  summary: string;
  features: string[];
  stack: string[];
  challenge: string;
  solution: string;
  results: string;
  lessons: string;
}

/** The site's own names for the freelance row; she doesn't show it. */
const FREELANCE = /^(freelance\s*(&|and)\s*contract work|client projects)$/i;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const lines = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

/** The Projects page writes some lines as her ("My first portfolio"); the
 *  assistant speaks about her, so its copy says "her". Site copy is unchanged. */
const thirdPerson = (line: string) =>
  line.replace(/\b(M|m)y\b/g, (_, m: string) => (m === "M" ? "Her" : "her"));

const STATIC_PAGES: Array<[string, string, string]> = [
  ["projects", "Projects", "projects"],
  ["about", "About", "about"],
  ["blog", "Blog", "blog"],
  ["book", "Book a call", "book"],
  ["hello", "Say hello", "hello"],
  ["brief", "Send a project brief", "brief"],
  ["kind-words", "Kind words", "kind-words"],
  ["privacy", "Privacy", "privacy"],
];

export function buildKnowledge(src: KnowledgeSource): Knowledge {
  const hidden = src.liveRows ? hiddenHandBuilt(src.liveRows) : new Set<string>();
  const live: Project[] = src.liveRows ? liveClientProjects(src.liveRows) : [];
  const projects: Project[] = [...PROJECTS.filter((p) => !hidden.has(p.slug)), ...live];

  const studies = caseStudies as Record<string, CaseStudyJson>;
  const caseStudyList = projects
    .filter((p) => studies[p.slug])
    .map((p) => {
      const c = studies[p.slug];
      return {
        page: `case-${p.slug}`,
        name: p.name,
        role: c.role,
        summary: c.summary,
        features: c.features,
        stack: c.stack,
        challenge: c.challenge,
        solution: c.solution,
        results: lines(c.results),
        lessons: lines(c.lessons),
      };
    });

  const pages: KnowledgePage[] = [
    ...STATIC_PAGES.map(([id, label, path]): KnowledgePage => ({ id, kind: "page", label, path })),
    ...projects.map((p): KnowledgePage => ({
      id: `case-${p.slug}`,
      kind: "case study",
      label: p.name,
      path: `projects/${p.slug}`,
    })),
  ];

  const skills = groupSkills(
    src.skills,
    projects.map(({ slug, name, stack }) => ({ slug, name, stack })),
  ).map((g) => ({ category: g.label, names: g.skills.map((s) => s.name) }));

  const { facts } = PERSON;

  return {
    generatedAt: src.now.toISOString(),
    profile: {
      name: PERSON.name,
      role: PERSON.role,
      employer: facts.employer,
      city: PERSON.city,
      facts: [
        facts.years,
        facts.mentored,
        facts.founded,
        facts.school,
        facts.certifications,
        facts.study,
      ],
    },
    contact: { email: PERSON.email, github: PERSON.github, linkedin: PERSON.linkedin },
    skills,
    projects: projects.map((p) => ({
      name: p.name,
      client: p.client,
      line: p.line,
      kind: p.kind,
      stack: p.stack,
      page: `case-${p.slug}`,
    })),
    // The page's own list: its snapshot brought up to date by the dashboard,
    // with drafts, planned and client rows left out (mergeEarlier).
    personalProjects: mergeEarlier(EARLIER_SNAPSHOT, src.liveRows ?? []).map((e) => ({
      name: e.name,
      line: thirdPerson(e.line),
      ...(e.year ? { year: e.year } : {}),
      stack: e.stack,
      page: "projects" as const,
    })),
    caseStudies: caseStudyList,
    certifications: src.certs.map((c) => ({ title: c.title, issuer: c.issuer, date: c.date })),
    career: src.journey
      .filter((j) => !FREELANCE.test(str(j.company)))
      .map((j) => ({
        role: str(j.role),
        company: str(j.company),
        period: str(j.period),
        description: str(j.description),
      })),
    education: src.education
      .filter((e) => e.isVisible !== false)
      .map((e) => ({
        school: str(e.institution),
        course: [str(e.degree), str(e.field)].filter(Boolean).join(", "),
        period: str(e.period),
      })),
    pages,
  };
}
