// Words and numbers for the Traffic page. Pure, so each label is tested.

const CHANNELS: Record<string, string> = {
  direct: "Direct",
  search: "Search engines",
  social: "Social media",
  email: "Email",
  paid: "Ads",
  referral: "Other sites",
};

const DEVICES: Record<string, string> = {
  mobile: "Phone",
  desktop: "Computer",
  tablet: "Tablet",
};

const FORMS: Record<string, string> = {
  contact: "Sent a message",
  booking: "Booked a call",
  inquiry: "Sent a project brief",
  newsletter: "Joined the newsletter",
  testimonial: "Left kind words",
  comment: "Commented on a post",
};

const UNKNOWN = "(unknown)";

export const channelLabel = (key: string) => CHANNELS[key] ?? key;

export const deviceLabel = (key: string) =>
  key === UNKNOWN ? "Unknown" : (DEVICES[key] ?? capitalise(key));

export const browserLabel = (key: string) => (key === UNKNOWN ? "Unknown" : capitalise(key));

let regions: Intl.DisplayNames | null | undefined;

/** "GH" → "Ghana". Countries are guessed from the browser's time zone. */
export function countryLabel(code: string): string {
  if (code === UNKNOWN || !code) return "Unknown";
  if (regions === undefined) {
    try {
      regions = new Intl.DisplayNames(["en-GB"], { type: "region" });
    } catch {
      regions = null;
    }
  }
  try {
    return regions?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export const pageLabel = (path: string) => (path === "/" ? "Home" : path);

/** "form_submit:booking" → "Booked a call". */
export function eventLabel(key: string): string {
  const [name, prop] = key.split(":");
  if (name === "form_submit") return FORMS[prop] ?? `Sent a ${prop} form`;
  if (name === "cta_click") return `Clicked “${prop?.replace(/-/g, " ")}”`;
  if (name === "outbound") return `Went on to ${prop}`;
  if (name === "link_tap") return `Links page tap: ${prop}`;
  if (name === "resume_download") return "Downloaded your CV";
  if (name === "chat_open") return "Opened the chat";
  return key;
}

function capitalise(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

const whole = new Intl.NumberFormat("en-GB");

export const formatCount = (n: number) => whole.format(n);

/** 76000 → "1m 16s"; 45000 → "45s"; null → "—". */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
}

export const formatPercent = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);

export interface Change {
  /** Up, down or level, for the icon; `good` says whether that's welcome. */
  dir: "up" | "down" | "level" | "new";
  good: boolean | null;
  /** What a reader hears and sees, e.g. "Up 12% on the 7 days before". */
  text: string;
}

/**
 * Change against the period before. For a rate where lower is better (bounce
 * rate), pass lowerIsBetter. Null when there's nothing to compare with.
 */
export function change(
  cur: number | null,
  prev: number | null | undefined,
  days: number,
  { lowerIsBetter = false, points = false } = {},
): Change | null {
  if (cur === null || prev === null || prev === undefined) return null;
  const span = `the ${days} days before`;
  if (prev === 0) {
    if (cur === 0) return { dir: "level", good: null, text: `None on ${span} either` };
    return { dir: "new", good: !lowerIsBetter, text: `New: none on ${span}` };
  }
  // Rates move in percentage points; counts in percent.
  const diff = points ? Math.round((cur - prev) * 100) : Math.round(((cur - prev) / prev) * 100);
  if (diff === 0) return { dir: "level", good: null, text: `Same as ${span}` };
  const up = diff > 0;
  const unit = points ? (Math.abs(diff) === 1 ? " point" : " points") : "%";
  return {
    dir: up ? "up" : "down",
    good: lowerIsBetter ? !up : up,
    text: `${up ? "Up" : "Down"} ${Math.abs(diff)}${unit} on ${span}`,
  };
}

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "2026-12-13" → "13 Dec". */
export const shortDay = (day: string) => dayFmt.format(new Date(`${day}T00:00:00Z`));
