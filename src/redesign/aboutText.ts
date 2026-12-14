/**
 * The About page's words. The dashboard's About tab can replace each one
 * (About row fields below); an empty field keeps the text here, so the page
 * reads the same until she saves her own.
 */
export interface AboutText {
  /** The line under her name. */
  summary: string;
  /** Her story, one paragraph per item. */
  story: string[];
  /** The line under the story. */
  signOff: string;
  /** "Based in" in the page's facts. */
  basedIn: string;
  /** The Bio section's paragraph, for anyone introducing her. */
  bio: string;
}

/** The About row's field for each, new names so the old site's title and story never show. */
export const ABOUT_TEXT_FIELDS = {
  summary: "aboutSummary",
  story: "aboutStory",
  signOff: "aboutSignOff",
  basedIn: "aboutBasedIn",
  bio: "aboutBio",
} as const;

/** The bio, with the students-mentored number from the dashboard. */
export const defaultBio = (mentored: number) =>
  `Illona Addae is a software and AI engineer based in Accra, Ghana, and the founder and ` +
  `executive director of SLINT Tech, a youth-led organisation that helps young Africans learn, ` +
  `build and give back. She is a software engineer at AmaliTech, ` +
  `where she completed the AWS re/Start programme and became an AWS Certified Cloud ` +
  `Practitioner. She graduated from Accra Technical University with a Higher National Diploma ` +
  `in Computer Science with First Class Honours, is now studying there for a BTech, and is ` +
  `studying for a BSc in Applied Artificial Intelligence at IU International University of ` +
  `Applied Sciences. She has mentored more than ${mentored} students.`;

export const defaultAboutText = (mentored: number): AboutText => ({
  summary:
    "Software and AI engineer in Accra, Ghana. Founder of SLINT Tech, and a mentor to the " +
    "next generation of African innovators.",
  story: [
    "At Accra Technical University I found technology: a language I could build, solve and " +
      "empower with. From my first real project to leading teams and mentoring peers, I " +
      "realised I wasn’t just coding, I was creating impact. That became SLINT Tech, a " +
      "youth-led organisation I founded to empower the next generation of African innovators.",
    "Today I’m a software engineer at AmaliTech, and I’m studying Applied Artificial " +
      "Intelligence.",
    "Under my brand, Oceaniccoder, I work as a developer, designer and leader. Whether I’m " +
      "writing code, designing an experience or helping someone new to tech, I build with " +
      "empathy, intention and vision. One project, one person, one purpose at a time.",
  ],
  signOff: "Illona Addae, founder of SLINT Tech.",
  basedIn: "Accra, Ghana",
  bio: defaultBio(mentored),
});

/** Paragraphs from a text box: split on blank lines, lines inside one joined. */
export const toParagraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

const filled = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** The page's words: the row's own where it has them, the defaults elsewhere. */
export function aboutTextFrom(row: Record<string, unknown> | undefined, mentored: number) {
  const d = defaultAboutText(mentored);
  const f = ABOUT_TEXT_FIELDS;
  const story = filled(row?.[f.story]);
  return {
    summary: filled(row?.[f.summary]) ?? d.summary,
    story: story ? toParagraphs(story) : d.story,
    signOff: filled(row?.[f.signOff]) ?? d.signOff,
    basedIn: filled(row?.[f.basedIn]) ?? d.basedIn,
    bio: filled(row?.[f.bio]) ?? d.bio,
  } satisfies AboutText;
}
