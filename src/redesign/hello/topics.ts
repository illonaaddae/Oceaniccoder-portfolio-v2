export type TopicId = "role" | "collaboration" | "speaking" | "other";

export interface HelloTopic {
  id: TopicId;
  label: string;
  subjectPlaceholder: string;
  messagePlaceholder: string;
}

/**
 * Audience-first topic options mapped onto the existing contact form's
 * `subject` field (max 200 chars on /api/submit/messages).
 */
export const HELLO_TOPICS: readonly HelloTopic[] = [
  {
    id: "role",
    label: "Role or hiring",
    subjectPlaceholder: "e.g. Frontend Engineer, remote",
    messagePlaceholder: "Share the role, team, and anything helpful to know before we talk.",
  },
  {
    id: "collaboration",
    label: "Collaboration",
    subjectPlaceholder: "e.g. Open-source or technical build",
    messagePlaceholder: "Tell me what you're working on and how you'd like to collaborate.",
  },
  {
    id: "speaking",
    label: "Speaking or mentoring",
    subjectPlaceholder: "e.g. Tech talk, panel, or mentorship",
    messagePlaceholder: "Share the event, topic, or what you'd like help with.",
  },
  {
    id: "other",
    label: "Other",
    subjectPlaceholder: "A short line on what this is about",
    messagePlaceholder: "What's on your mind?",
  },
] as const;

export const MAX_SUBJECT_INPUT = 170;
const MAX_SERVER_SUBJECT = 200;

export function getTopic(id: TopicId): HelloTopic {
  return HELLO_TOPICS.find((t) => t.id === id) ?? HELLO_TOPICS[0];
}

/** Maps the optional `?about=` query parameter to a valid topic. */
export function topicFromQuery(about: string | null): TopicId {
  const value = about?.trim().toLowerCase();
  if (!value) return "role";
  if (value === "project" || value === "collaboration" || value === "collab") {
    return "collaboration";
  }
  if (value === "speaking" || value === "talk" || value === "mentoring" || value === "mentorship") {
    return "speaking";
  }
  if (value === "other" || value === "general") {
    return "other";
  }
  return "role";
}

/**
 * Produces the `subject` string sent to /api/submit/messages so the chosen
 * topic is always preserved without adding new backend fields.
 */
export function composeSubject(topicId: TopicId, customSubject: string): string {
  const label = getTopic(topicId).label;
  const trimmed = customSubject.trim();
  if (!trimmed) return label;
  if (trimmed.toLowerCase().startsWith(label.toLowerCase())) {
    return trimmed.slice(0, MAX_SERVER_SUBJECT);
  }
  return `${label}: ${trimmed}`.slice(0, MAX_SERVER_SUBJECT);
}
