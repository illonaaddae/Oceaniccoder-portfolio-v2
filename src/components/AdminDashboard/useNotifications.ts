import { useCallback, useState, useEffect } from "react";
import { getBookings } from "@/services/api/bookings";
import { getInquiries } from "@/services/api/inquiries";
import { getAllComments } from "@/services/api/comments";
import type { Message } from "@/types";
import type { TabType } from "./types";

export interface NotificationItem {
  id: string;
  type: "message" | "booking" | "inquiry" | "comment";
  /** Who: the person who wrote, booked or sent the brief. */
  label: string;
  /** What: the subject, call type, project or comment. */
  sublabel?: string;
  time: string;
  tab: TabType;
}

/**
 * Aggregate actionable admin items (unread messages, pending bookings, new
 * inquiries, unapproved comments) into one notification feed + count.
 * Messages come from already-loaded admin data; the rest are polled.
 */
export function useNotifications(messages: Message[]): {
  items: NotificationItem[];
  count: number;
  /** Fetch again now, after something changed (a brief marked reviewed). */
  reload: () => void;
} {
  const [others, setOthers] = useState<NotificationItem[]>([]);
  const [run, setRun] = useState(0);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const [bookings, inquiries, comments] = await Promise.all([
        getBookings().catch(() => []),
        getInquiries().catch(() => []),
        getAllComments().catch(() => []),
      ]);
      if (!active) return;

      const items: NotificationItem[] = [];

      for (const b of bookings) {
        if (b.status === "pending") {
          items.push({
            id: `booking-${b.$id}`,
            type: "booking",
            label: b.name || "Someone",
            sublabel: b.meetingType || "A call",
            time: b.$createdAt || "",
            tab: "bookings",
          });
        }
      }

      for (const i of inquiries) {
        if (i.status === "new") {
          items.push({
            id: `inquiry-${i.$id}`,
            type: "inquiry",
            label: i.name || "Someone",
            sublabel: i.projectType || "A project brief",
            time: i.$createdAt || "",
            tab: "client-work",
          });
        }
      }

      for (const c of comments) {
        if (!c.isApproved) {
          items.push({
            id: `comment-${c.$id}`,
            type: "comment",
            label: c.authorName || "Someone",
            sublabel: c.content,
            time: c.$createdAt || "",
            tab: "comments",
          });
        }
      }

      setOthers(items);
    };

    load();
    const id = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [run]);

  const messageItems: NotificationItem[] = messages
    .filter((m) => !m.status || m.status === "new")
    .map((m) => ({
      id: `message-${m.$id}`,
      type: "message",
      label: m.name || "Someone",
      sublabel: m.subject || "New message",
      time: m.$createdAt || "",
      tab: "messages",
    }));

  const items = [...messageItems, ...others].sort((a, b) => b.time.localeCompare(a.time));

  const reload = useCallback(() => setRun((n) => n + 1), []);
  return { items, count: items.length, reload };
}

/** How many items wait in each tab, from the notification feed. */
export function waitingCounts(items: NotificationItem[]): Partial<Record<TabType, number>> {
  const counts: Partial<Record<TabType, number>> = {};
  for (const n of items) counts[n.tab] = (counts[n.tab] ?? 0) + 1;
  return counts;
}
