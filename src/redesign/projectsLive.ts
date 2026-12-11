import { useEffect, useMemo, useState } from "react";
import { COLLECTIONS } from "@/services/api/collections";
import { getJson } from "@/services/api/dataApi";
import caseStudies from "./caseStudies.json";
import { PROJECTS, type Project } from "./data";
import type { EarlierProject } from "./earlierLive";

/**
 * The dashboard's Projects tab, as the redesigned Projects page uses it. Each
 * row's `kind` (set in the project form) says which list it belongs in:
 * "client" goes with the client projects, "personal" with the earlier ones.
 * Rows without a kind keep their old place, so nothing moves until she says.
 */
export interface LiveRow {
  $id: string;
  kind?: "client" | "personal";
  title?: string;
  slug?: string;
  description?: string;
  category?: string;
  technologies?: string[];
  year?: string;
  liveUrl?: string;
  githubUrl?: string;
  image?: string;
  status?: string;
  $createdAt?: string;
}

/** The three client projects with hand-made pages, by dashboard id → slug. */
const HAND_BUILT = new Map(
  Object.entries(caseStudies as Record<string, { id: string }>).map(([slug, s]) => [s.id, slug]),
);
const HAND_BUILT_SLUGS = new Set(HAND_BUILT.values());

const https = (u?: string) => (u && /^https:\/\//.test(u.trim()) ? u.trim() : undefined);
const inProgress = (status?: string) => (status ? /progress/i.test(status) : undefined);
/** Draft and Planning projects in the dashboard stay off the public page. */
const unpublished = (status?: string) => /^\s*(draft|planning)\s*$/i.test(status ?? "");
const newestFirst = (a: LiveRow, b: LiveRow) =>
  (b.$createdAt ?? "").localeCompare(a.$createdAt ?? "");
const stackOf = (row: LiveRow) => (row.technologies ?? []).map((t) => t.trim()).filter(Boolean);

/** The snapshot of earlier projects, brought up to date by the dashboard. */
export function mergeEarlier(snapshot: EarlierProject[], rows: LiveRow[]): EarlierProject[] {
  const byId = new Map(rows.map((r) => [r.$id, r]));
  const known = new Set(snapshot.map((p) => p.id));

  const kept = snapshot
    .filter((p) => byId.get(p.id)?.kind !== "client" && !unpublished(byId.get(p.id)?.status))
    .map((p) => {
      const row = byId.get(p.id);
      if (!row) return p;
      return {
        ...p,
        liveUrl: https(row.liveUrl) ?? p.liveUrl,
        // Only where the copy has a repo: some are private now.
        codeUrl: p.codeUrl ? (https(row.githubUrl) ?? p.codeUrl) : undefined,
        image: https(row.image) ?? p.image,
        inProgress: inProgress(row.status) ?? p.inProgress,
      };
    });

  const added = rows
    .filter(
      (r) =>
        r.kind === "personal" &&
        r.title &&
        !unpublished(r.status) &&
        !known.has(r.$id) &&
        !HAND_BUILT.has(r.$id),
    )
    .sort(newestFirst)
    .map((r): EarlierProject => ({
      id: r.$id,
      name: r.title as string,
      line: r.description ?? "",
      year: r.year,
      stack: stackOf(r),
      liveUrl: https(r.liveUrl),
      codeUrl: https(r.githubUrl),
      image: https(r.image),
      inProgress: inProgress(r.status),
    }));

  return [...added, ...kept];
}

/** Client projects added in the dashboard after the three hand-made pages. */
export function liveClientProjects(rows: LiveRow[]): Project[] {
  const taken = new Set(HAND_BUILT_SLUGS);
  return rows
    .filter(
      (r) => r.kind === "client" && r.title && !unpublished(r.status) && !HAND_BUILT.has(r.$id),
    )
    .sort(newestFirst)
    .map((r) => {
      const wanted = r.slug?.trim().toLowerCase();
      const slug = wanted && /^[a-z0-9-]+$/.test(wanted) && !taken.has(wanted) ? wanted : r.$id;
      taken.add(slug);
      const url = https(r.liveUrl);
      const image = https(r.image);
      const name = r.title as string;
      return {
        slug,
        liveId: r.$id,
        name,
        client: name,
        line: r.description ?? "",
        kind: "Project",
        service: r.category ?? "",
        field: "",
        url,
        status: url && !inProgress(r.status) ? "Live" : undefined,
        year: r.year ?? "",
        stack: stackOf(r),
        // The dashboard doesn't store a screenshot's size; the frame crops to fit.
        desktop: image
          ? { src: image, alt: `${name}, home page`, width: 1440, height: 900 }
          : undefined,
        problem: "",
        built: [],
        result: "",
      };
    });
}

/** Slugs of hand-made client pages whose dashboard row is a draft or still planned. */
export function hiddenHandBuilt(rows: LiveRow[]): Set<string> {
  const hidden = new Set<string>();
  for (const r of rows) {
    const slug = HAND_BUILT.get(r.$id);
    if (slug && unpublished(r.status)) hidden.add(slug);
  }
  return hidden;
}

// One request for every component on the page that needs the rows.
let pending: Promise<LiveRow[]> | null = null;
function loadRows(): Promise<LiveRow[]> {
  pending ??= getJson<{ documents: LiveRow[] }>(`/api/data/${COLLECTIONS.PROJECTS}`)
    .then((r) => r.documents)
    .catch(() => {
      // Local dev has no /api, or it's down: the copies stand. Try again next visit.
      pending = null;
      return [] as LiveRow[];
    })
    .then(async (rows) => {
      // Local preview only: `?sample` adds made-up projects, even with /api down.
      // Dropped from builds.
      if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("sample")) {
        const { sampleRows } = await import("./projectsSample");
        return [...rows, ...sampleRows()];
      }
      return rows;
    });
  return pending;
}

/** The dashboard's rows, and whether the answer (or a failure) has come back. */
export function useLiveRows(): { rows: LiveRow[]; settled: boolean } {
  const [state, setState] = useState<{ rows: LiveRow[]; settled: boolean }>({
    rows: [],
    settled: false,
  });
  useEffect(() => {
    let alive = true;
    loadRows().then((rows) => {
      if (alive) setState({ rows, settled: true });
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** Every client project: the hand-made pages first, then the dashboard's. */
export function useClientProjects(): { projects: Project[]; settled: boolean } {
  const { rows, settled } = useLiveRows();
  const projects = useMemo(() => {
    const hidden = hiddenHandBuilt(rows);
    return [...PROJECTS.filter((p) => !hidden.has(p.slug)), ...liveClientProjects(rows)];
  }, [rows]);
  return { projects, settled };
}
