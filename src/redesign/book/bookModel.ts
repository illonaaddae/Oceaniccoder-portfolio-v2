import { PERSON } from "../data";
export const TIME_SLOTS = [
  "09:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "01:00 PM",
  "02:00 PM",
  "03:00 PM",
  "04:00 PM",
  "05:00 PM",
] as const;

export const MEETING_TYPES = [
  { id: "discovery", label: "Discovery Call", duration: "30 min" },
  { id: "project", label: "Project Discussion", duration: "60 min" },
  { id: "mentorship", label: "Mentorship Session", duration: "45 min" },
  { id: "general", label: "General Chat", duration: "30 min" },
] as const;

export const TIMEZONES = (() => {
  const supported = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
  return supported.supportedValuesOf?.("timeZone") ?? ["UTC"];
})();

const COMMON_ZONES = [
  "Africa/Accra",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Cairo",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "UTC",
];

export function timezoneLabel(zone: string, now = new Date()): string {
  const segments = zone.split("/");
  const city = segments[segments.length - 1]?.replace(/_/g, " ") ?? zone;
  const offset = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    timeZoneName: "shortOffset",
  })
    .formatToParts(now)
    .find((part) => part.type === "timeZoneName")?.value;
  const readableOffset = offset === "GMT" ? "GMT+0" : (offset?.replace(/^UTC/, "GMT") ?? "GMT+0");
  return `${city} · ${readableOffset}`;
}

export const TIMEZONE_GROUPS = (() => {
  const rank = new Map(COMMON_ZONES.map((zone, index) => [zone, index]));
  const regions = new Map<string, string[]>();
  for (const zone of TIMEZONES) {
    const region = zone.includes("/") ? zone.split("/")[0] : "Other";
    const entries = regions.get(region) ?? [];
    entries.push(zone);
    regions.set(region, entries);
  }
  const orderedRegions = [
    "Africa",
    "America",
    "Europe",
    "Asia",
    "Australia",
    "Pacific",
    "Atlantic",
    "Indian",
    "Arctic",
    "Antarctica",
    "Other",
  ];
  return orderedRegions.flatMap((region) => {
    const zones = regions.get(region);
    if (!zones) return [];
    zones.sort((a, b) => {
      const aRank = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
      const bRank = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
      return aRank - bRank || a.localeCompare(b);
    });
    return [
      {
        group: region,
        options: zones.map((zone) => ({ value: zone, label: timezoneLabel(zone) })),
      },
    ];
  });
})();

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function shiftDate(date: Date, days: number): Date {
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  shifted.setDate(shifted.getDate() + days);
  return shifted;
}

export function isValidContact(name: string, email: string): boolean {
  return Boolean(name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function slotUnavailable(
  slot: string,
  availability: Record<string, boolean>,
  booked: ReadonlySet<string>,
): boolean {
  return availability[slot] === false || booked.has(slot);
}

export function readableDate(date: string, timezone: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: timezone,
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

/* What a failed booking tells the visitor: what happened, what to do
   next, and, when the fault is on this side, a way to book by email. */
export type BookingProblem = { title: string; detail: string; offerEmail: boolean };

export const PROBLEMS = {
  server: {
    title: "Your call isn’t booked yet.",
    detail:
      "Something went wrong on my side, not with your details. Try again in a minute, or email me the time and I’ll set it up.",
    offerEmail: true,
  },
  slow: {
    title: "Still waiting to hear back.",
    detail:
      "This is taking longer than usual, so your booking may have gone through. Check your inbox for the invitation before you try again.",
    offerEmail: false,
  },
  busy: {
    title: "Too many tries in a row.",
    detail: "Wait a minute, then try again.",
    offerEmail: true,
  },
} satisfies Record<string, BookingProblem>;

export function problemFor(status: number, data: { error?: string }): BookingProblem {
  if (status === 429) return PROBLEMS.busy;
  if (status === 400 && data.error && data.error !== "booking_failed") {
    const reason = data.error.charAt(0).toUpperCase() + data.error.slice(1).replace(/\.?$/, ".");
    return {
      title: "Something needs a second look.",
      detail: `${reason} Fix it above, then confirm again.`,
      offerEmail: false,
    };
  }
  return PROBLEMS.server;
}

export function bookingMailto(call: {
  topic: string;
  date: string;
  time: string;
  zone: string;
  name: string;
}): string {
  const subject = `Call request: ${call.topic}, ${call.date} at ${call.time} (${call.zone} time)`;
  const body = `Hi Illona,\n\nThe booking page didn’t go through, so I’m emailing instead. I’d like ${call.topic} on ${call.date} at ${call.time}, ${call.zone} time.\n\n${call.name}`;
  return `mailto:${PERSON.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
