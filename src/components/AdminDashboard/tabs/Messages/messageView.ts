import type { Message } from "@/types";

/** Messages (MessagesTab.tsx): filters, search, status words and sorting. */

export type MessageStatus = NonNullable<Message["status"]>;
export type MessageFilter = "all" | "new" | "waiting" | "replied";
export type SortKey = "from" | "status" | "date";

export const FILTERS: MessageFilter[] = ["all", "new", "waiting", "replied"];
export const FILTER_LABELS: Record<MessageFilter, string> = {
  all: "All",
  new: "New",
  waiting: "Needs reply",
  replied: "Replied",
};

/** A message with no status yet has not been opened. */
export const statusOf = (m: Message): MessageStatus => m.status ?? "new";

/** New and read messages both still wait for an answer. */
export const needsReply = (m: Message) => statusOf(m) !== "replied";

export function inFilter(m: Message, f: MessageFilter): boolean {
  if (f === "all") return true;
  if (f === "waiting") return needsReply(m);
  return statusOf(m) === f;
}

export function matchesSearch(m: Message, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [m.name, m.email, m.subject, m.message].some((v) => v?.toLowerCase().includes(q));
}

export const STATUS_LABEL: Record<MessageStatus, string> = {
  new: "New",
  read: "Read",
  replied: "Replied",
};
export const STATUS_TONE: Record<MessageStatus, "info" | "warn" | "ok"> = {
  new: "info",
  read: "warn",
  replied: "ok",
};
const STATUS_ORDER: MessageStatus[] = ["new", "read", "replied"];

const time = (m: Message) => (m.$createdAt ? new Date(m.$createdAt).getTime() || 0 : 0);

export function compareMessages(a: Message, b: Message, key: SortKey): number {
  if (key === "from") return (a.name ?? "").localeCompare(b.name ?? "");
  if (key === "status")
    return STATUS_ORDER.indexOf(statusOf(a)) - STATUS_ORDER.indexOf(statusOf(b));
  return time(a) - time(b);
}

/** The first line or so of a message, for the list. */
export function snippet(text: string | undefined, max = 120): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** "Ama Mensah" → "AM"; "?" when there is no name. */
export function initials(name: string | undefined): string {
  return (
    (name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase() || "?"
  );
}
