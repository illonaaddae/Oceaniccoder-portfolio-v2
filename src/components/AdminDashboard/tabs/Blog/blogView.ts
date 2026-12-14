// The Blog tab's list logic: filters, search and sorting. No React here.
import type { BlogPost, BlogViewStats } from "@/types";

export type PostFilter = "all" | "published" | "drafts" | "featured";
export const FILTERS: PostFilter[] = ["all", "published", "drafts", "featured"];
export const FILTER_LABELS: Record<PostFilter, string> = {
  all: "All",
  published: "Published",
  drafts: "Drafts",
  featured: "Featured",
};

/** A post is live unless it was saved as a draft. */
export const isPublished = (p: BlogPost) => p.published !== false;

export function inFilter(p: BlogPost, f: PostFilter): boolean {
  if (f === "published") return isPublished(p);
  if (f === "drafts") return !isPublished(p);
  if (f === "featured") return !!p.featured;
  return true;
}

export function matchesSearch(p: BlogPost, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [p.title, p.excerpt, p.category, ...(p.tags ?? [])].some((v) =>
    v?.toLowerCase().includes(q),
  );
}

export type SortKey = "title" | "category" | "readers" | "status" | "date";

const time = (iso?: string) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
};

export function comparePosts(
  a: BlogPost,
  b: BlogPost,
  key: SortKey,
  stats: Record<string, BlogViewStats>,
): number {
  switch (key) {
    case "title":
      return a.title.localeCompare(b.title);
    case "category":
      return (a.category || "~").localeCompare(b.category || "~") || a.title.localeCompare(b.title);
    case "readers":
      return (stats[a.$id]?.readers ?? 0) - (stats[b.$id]?.readers ?? 0);
    case "status":
      // Published first when ascending.
      return Number(!isPublished(a)) - Number(!isPublished(b));
    case "date":
      return time(a.publishedAt) - time(b.publishedAt);
  }
}

/** Unique readers across every post. */
export const totalReaders = (stats: Record<string, BlogViewStats>) =>
  Object.values(stats).reduce((sum, s) => sum + (s.readers || 0), 0);
