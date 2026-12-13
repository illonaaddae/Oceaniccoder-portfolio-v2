// The Projects tab's list logic: filters, search and sorting. No React here.
import type { Project } from "@/types";
import caseStudies from "@/redesign/caseStudies.json";

export type ProjectFilter = "all" | "client" | "personal" | "featured" | "drafts";
export const FILTERS: ProjectFilter[] = ["all", "client", "personal", "featured", "drafts"];
export const FILTER_LABELS: Record<ProjectFilter, string> = {
  all: "All",
  client: "Client",
  personal: "Personal",
  featured: "Featured",
  drafts: "Drafts",
};

// The client projects with hand-made pages on the site, by dashboard id. The
// site lists them as client work whatever their row says.
const HAND_BUILT_CLIENT_IDS = new Set(
  Object.values(caseStudies as Record<string, { id: string }>).map((s) => s.id),
);

/**
 * A row's own kind wins. Older rows have none: the site lists those as personal,
 * except the hand-built client pages, and so does this.
 */
export const isClient = (p: Pick<Project, "$id" | "kind">) =>
  p.kind ? p.kind === "client" : HAND_BUILT_CLIENT_IDS.has(p.$id);
export const isDraft = (p: Project) => p.status === "draft";

export function inFilter(p: Project, f: ProjectFilter): boolean {
  if (f === "client") return isClient(p);
  if (f === "personal") return !isClient(p);
  if (f === "featured") return !!p.featured;
  if (f === "drafts") return isDraft(p);
  return true;
}

export function matchesSearch(p: Project, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [p.title, p.description, p.category, p.year, ...(p.technologies ?? [])].some((v) =>
    v?.toLowerCase().includes(q),
  );
}

/** The words the list shows for a status. "published" is an older spelling of Completed. */
export function statusLabel(status?: string): string {
  if (!status || status === "published") return "Completed";
  if (status === "draft") return "Draft";
  return status;
}

export type StatusTone = "ok" | "warn" | "info" | "muted";
export function statusTone(status?: string): StatusTone {
  const label = statusLabel(status);
  if (label === "Completed") return "ok";
  if (label === "In Progress") return "info";
  if (label === "Draft") return "warn";
  return "muted";
}

export type SortKey = "title" | "kind" | "status" | "year";

// Completed, then work under way, then plans, then drafts.
const STATUS_ORDER = ["Completed", "In Progress", "Planning", "Draft"];
const statusRank = (p: Project) => {
  const i = STATUS_ORDER.indexOf(statusLabel(p.status));
  return i === -1 ? STATUS_ORDER.length : i;
};
const yearOf = (p: Project) => {
  const y = parseInt(p.year ?? "", 10);
  return Number.isNaN(y) ? 0 : y;
};

export function compareProjects(a: Project, b: Project, key: SortKey): number {
  const byTitle = a.title.localeCompare(b.title);
  switch (key) {
    case "title":
      return byTitle;
    case "kind":
      // Client first when ascending.
      return Number(!isClient(a)) - Number(!isClient(b)) || byTitle;
    case "status":
      return statusRank(a) - statusRank(b) || byTitle;
    case "year":
      return yearOf(a) - yearOf(b) || byTitle;
  }
}
