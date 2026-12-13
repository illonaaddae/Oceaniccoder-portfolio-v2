import { useEffect, useMemo, useState } from "react";
import { COLLECTIONS } from "@/services/api/collections";
import { getJson, listRows } from "@/services/api/dataApi";
import snapshot from "./caseStudies.json";

/**
 * The long story of a project, as written in the admin dashboard (Projects tab:
 * role, timeline, key features, lessons; and its case study: challenge,
 * solution, results). caseStudies.json is a copy taken on 2026-12-11 so the
 * page renders straight away and in local dev, where /api isn't served. On the
 * live site the page then reads the dashboard, so edits there show up here.
 */
export interface CaseStory {
  id: string;
  role?: string;
  timeline?: string;
  team?: string;
  summary?: string;
  features: string[];
  lessons?: string;
  stack: string[];
  challenge?: string;
  solution?: string;
  results?: string;
  liveUrl?: string;
  /** GitHub repo, from the Projects tab's GitHub URL. */
  repoUrl?: string;
}

const SNAPSHOT = snapshot as Record<string, CaseStory>;

interface LiveProject {
  role?: string;
  timeline?: string;
  teamSize?: string;
  description?: string;
  keyFeatures?: string[];
  lessonsLearned?: string;
  technologies?: string[];
  liveUrl?: string;
  githubUrl?: string;
}
interface LiveCaseStudy {
  challenge?: string;
  solution?: string;
  results?: string;
}

const clean = (list?: string[]) =>
  (list ?? []).map((s) => s.replace(/^-\s*/, "").trim().replace(/,$/, "")).filter(Boolean);

async function readLive(id: string): Promise<Partial<CaseStory>> {
  const where = encodeURIComponent(JSON.stringify({ $id: id }));
  const [projects, studies] = await Promise.all([
    getJson<{ documents: LiveProject[] }>(`/api/data/${COLLECTIONS.PROJECTS}?where=${where}`),
    listRows<LiveCaseStudy>(COLLECTIONS.PROJECT_CASE_STUDIES, { where: { projectId: id } }),
  ]);
  const p = projects.documents[0];
  const c = studies.documents[0];
  if (!p) return {};
  return {
    role: p.role,
    timeline: p.timeline,
    team: p.teamSize,
    summary: p.description,
    features: clean(p.keyFeatures),
    lessons: p.lessonsLearned,
    stack: clean(p.technologies),
    liveUrl: p.liveUrl,
    // "https://github.com/a/b.git?tab=readme" -> "https://github.com/a/b"
    repoUrl: p.githubUrl
      ?.trim()
      .replace(/[?#].*$/, "")
      .replace(/\.git$/, ""),
    ...(c ? { challenge: c.challenge, solution: c.solution, results: c.results } : {}),
  };
}

/**
 * The snapshot now, the dashboard's copy once it arrives. A client project
 * added in the dashboard has no snapshot: its story comes from there alone.
 */
export function useCaseStory(slug: string | undefined, liveId?: string): CaseStory | undefined {
  const base = useMemo<CaseStory | undefined>(() => {
    if (slug && SNAPSHOT[slug]) return SNAPSHOT[slug];
    return liveId ? { id: liveId, features: [], stack: [] } : undefined;
  }, [slug, liveId]);
  const [live, setLive] = useState<Partial<CaseStory>>({});

  useEffect(() => {
    setLive({});
    if (!base) return;
    let alive = true;
    readLive(base.id)
      .then((fresh) => {
        if (!alive) return;
        // Keep the snapshot's value wherever the dashboard field is empty.
        const kept = Object.fromEntries(
          Object.entries(fresh).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : !!v)),
        );
        setLive(kept);
      })
      .catch(() => {
        // No API here (local dev) or it's down: the snapshot stands.
      });
    return () => {
      alive = false;
    };
  }, [base]);

  return base ? { ...base, ...live } : undefined;
}

/** A block of dashboard text: paragraphs, bullet lists and short sub-headings. */
export type Block =
  | { kind: "p"; text: string }
  | { kind: "h"; text: string }
  | { kind: "list"; items: { lead?: string; text: string }[] };

/** "Trust at a distance. Clients pay…" → a bold lead and the rest. */
function splitLead(item: string): { lead?: string; text: string } {
  const m = item.match(/^([^.]{3,60}\.)\s+(.+)$/s);
  return m ? { lead: m[1], text: m[2] } : { text: item };
}

export function toBlocks(source: string | undefined): Block[] {
  if (!source) return [];
  const blocks: Block[] = [];
  for (const chunk of source.trim().split(/\n\s*\n/)) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines.every((l) => l.startsWith("- "))) {
      blocks.push({ kind: "list", items: lines.map((l) => splitLead(l.slice(2).trim())) });
      continue;
    }
    for (const line of lines) {
      if (line.startsWith("- ")) {
        const prev = blocks[blocks.length - 1];
        const item = splitLead(line.slice(2).trim());
        if (prev?.kind === "list") prev.items.push(item);
        else blocks.push({ kind: "list", items: [item] });
      } else if (line.length < 60 && !/[.:!?]$/.test(line)) {
        blocks.push({ kind: "h", text: line });
      } else {
        blocks.push({ kind: "p", text: line });
      }
    }
  }
  return blocks;
}
