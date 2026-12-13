import type { Testimonial } from "@/types";

/** Testimonials (TestimonialsTab.tsx): filters, search and sorting. */

export type TestimonialFilter = "all" | "waiting" | "published" | "featured";
export type SortKey = "who" | "rating" | "status" | "added";

export const FILTERS: TestimonialFilter[] = ["all", "waiting", "published", "featured"];
export const FILTER_LABELS: Record<TestimonialFilter, string> = {
  all: "All",
  waiting: "Waiting",
  published: "Published",
  featured: "Featured",
};

/** A visitor's testimonial waits for approval; missing means approved. */
export const isWaiting = (t: Testimonial) => t.approved === false;

export function inFilter(t: Testimonial, f: TestimonialFilter): boolean {
  if (f === "waiting") return isWaiting(t);
  if (f === "published") return !isWaiting(t);
  if (f === "featured") return !!t.featured;
  return true;
}

export function matchesSearch(t: Testimonial, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [t.name, t.role, t.company, t.content].some((v) => v?.toLowerCase().includes(q));
}

/** "Senior developer at Acme", or just the role. */
export const roleLine = (t: Testimonial) =>
  [t.role, t.company].filter(Boolean).join(t.role && t.company ? " at " : "");

const added = (t: Testimonial) => (t.$createdAt ? new Date(t.$createdAt).getTime() || 0 : 0);

export function compareTestimonials(a: Testimonial, b: Testimonial, key: SortKey): number {
  if (key === "who") return (a.name ?? "").localeCompare(b.name ?? "");
  if (key === "rating") return (a.rating ?? 0) - (b.rating ?? 0);
  if (key === "status") return Number(isWaiting(b)) - Number(isWaiting(a));
  return added(a) - added(b);
}

/** The average rating to one decimal, "0" when none are rated. */
export function averageRating(list: Testimonial[]): string {
  const rated = list.filter((t) => (t.rating ?? 0) > 0);
  if (rated.length === 0) return "0";
  const avg = rated.reduce((s, t) => s + (t.rating ?? 0), 0) / rated.length;
  return avg.toFixed(1).replace(/\.0$/, "");
}
