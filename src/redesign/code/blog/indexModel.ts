import type { BlogPost } from "@/types";

/** How many archive rows each page of the Writing index shows. */
export const PAGE_SIZE = 10;

export type Topic = { name: string; count: number };

/** Every category in use, with how many posts it has: biggest first, then A–Z. */
export function topicsOf(posts: BlogPost[]): Topic[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    const name = p.category?.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Posts in a topic (or all) whose title, excerpt or category has the query. */
export function filterPosts(posts: BlogPost[], topic: string | null, query: string): BlogPost[] {
  const q = norm(query);
  return posts.filter((p) => {
    if (topic && p.category?.trim() !== topic) return false;
    if (!q) return true;
    return norm(`${p.title} ${p.excerpt ?? ""} ${p.category ?? ""}`).includes(q);
  });
}

export type YearGroup = { year: string; posts: BlogPost[] };

/** Consecutive posts by publish year, keeping the given order; undated last. */
export function groupByYear(posts: BlogPost[]): YearGroup[] {
  const groups: YearGroup[] = [];
  const undated: BlogPost[] = [];
  for (const p of posts) {
    const d = p.publishedAt ? new Date(p.publishedAt) : null;
    if (!d || Number.isNaN(d.valueOf())) {
      undated.push(p);
      continue;
    }
    const year = String(d.getUTCFullYear());
    const last = groups[groups.length - 1];
    if (last?.year === year) last.posts.push(p);
    else groups.push({ year, posts: [p] });
  }
  if (undated.length) groups.push({ year: "Undated", posts: undated });
  return groups;
}

/** The stored read time, or one worked out from the words (220 a minute). */
export function readTimeOf(post: BlogPost): string {
  if (post.readTime?.trim()) return post.readTime.trim();
  const words = (post.content ?? "").split(/\s+/).filter(Boolean).length;
  if (!words) return "";
  return `${Math.max(1, Math.round(words / 220))} min read`;
}

/**
 * The posts either side of one in a newest-first list: `older` is the one to
 * read next, `newer` the one before it. Missing ends are null.
 */
export function neighbours(
  posts: BlogPost[],
  slug: string,
): { newer: BlogPost | null; older: BlogPost | null } {
  const i = posts.findIndex((p) => p.slug === slug);
  if (i === -1) return { newer: null, older: null };
  return { newer: posts[i - 1] ?? null, older: posts[i + 1] ?? null };
}
