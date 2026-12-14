import type { Comment } from "@/types";

/**
 * Comments (CommentsTab.tsx): filters, search and sorting. A comment goes on
 * the site as soon as it's posted (api/shared/submissions.js); isApproved
 * false means the admin hid it.
 */

export type CommentFilter = "all" | "shown" | "hidden" | "replies";
export type SortKey = "who" | "status" | "date";

export const FILTERS: CommentFilter[] = ["all", "shown", "hidden", "replies"];
export const FILTER_LABELS: Record<CommentFilter, string> = {
  all: "All",
  shown: "On the site",
  hidden: "Hidden",
  replies: "Replies",
};

export const isHidden = (c: Comment) => c.isApproved === false;

export function inFilter(c: Comment, f: CommentFilter): boolean {
  if (f === "shown") return !isHidden(c);
  if (f === "hidden") return isHidden(c);
  if (f === "replies") return !!c.parentId;
  return true;
}

export function matchesSearch(c: Comment, query: string, postTitle: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [c.authorName, c.authorEmail, c.content, postTitle].some((v) =>
    v?.toLowerCase().includes(q),
  );
}

const time = (c: Comment) => (c.$createdAt ? new Date(c.$createdAt).getTime() || 0 : 0);

export function compareComments(a: Comment, b: Comment, key: SortKey): number {
  if (key === "who") return (a.authorName ?? "").localeCompare(b.authorName ?? "");
  if (key === "status") return Number(isHidden(b)) - Number(isHidden(a));
  return time(a) - time(b);
}
