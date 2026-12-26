/**
 * Content for the redesign preview. Only facts Illona has given, or that can be
 * read from her own repos, go here. Anything else is a `todo` string: the case
 * pages leave it out, and a TodoNote shows it as "to fill in" only in local dev.
 */
import { IMAGES } from "@/utils/imageUrls";

export const PERSON = {
  name: "Illona Addae",
  role: "Software engineer",
  /** Her brand: the domain, the logo, and the big word in the footer. */
  brand: "Oceaniccoder",
  city: "Accra",
  email: "hello@oceaniccoder.dev",
  github: "https://github.com/illonaaddae",
  linkedin: "https://www.linkedin.com/in/illonaaddae/",
  x: "https://x.com/illonaaddae",
  instagram: "https://www.instagram.com/illonaaddae/",
  youtube: "https://www.youtube.com/@iam_illona",
  tiktok: "https://www.tiktok.com/@illonaaddae",
  photos: {
    headshot: IMAGES.headshot,
    profile: IMAGES.profile,
  },
  /** Straight from her notes. */
  facts: {
    employer: "AmaliTech",
    study: "Applied AI student",
    years: "3+ years",
    mentored: "20+ students mentored",
    founded: "Founded SLINT Tech",
    school: "Accra Technical University",
    certifications: "11+ certifications",
  },
  replyTime: "within 24 hours",
};

/** A marker for copy still to come: left out of the built site, a dashed note in dev. */
export const todo = (what: string) => ({ todo: what }) as const;
export type Todo = ReturnType<typeof todo>;
export const isTodo = (v: unknown): v is Todo => typeof v === "object" && v !== null && "todo" in v;

export interface Shot {
  src: string;
  /** The same screen in the site's dark theme, shown when the page is dark. */
  dark?: string;
  alt: string;
  width: number;
  height: number;
}

export interface Project {
  slug: string;
  /** Dashboard id, for client projects added there rather than written here. */
  liveId?: string;
  name: string;
  client: string;
  /** One plain line: who it's for and what it does. */
  line: string;
  kind: "Project" | "Personal";
  /** Büro-style caption: what was built, and the line of business. */
  service: string;
  field: string;
  url?: string;
  status?: "Live";
  /** Started, from the repo's first commit. */
  year: string;
  /** Read from the repo's package.json; Illona to confirm. */
  stack: string[];
  desktop?: Shot;
  phone?: Shot;
  photo?: Shot;
  problem: string | Todo;
  built: Array<string | Todo>;
  result: string | Todo;
}

const shot = (
  file: string,
  alt: string,
  width: number,
  height: number,
  darkFile?: string,
): Shot => ({
  src: `/redesign/${file}`,
  dark: darkFile && `/redesign/${darkFile}`,
  alt,
  width,
  height,
});

export const PROJECTS: Project[] = [
  {
    slug: "west-africa-wander",
    name: "West Africa Wander",
    client: "West Africa Wander",
    line: "Booking and staged payments for a travel company in Ghana.",
    kind: "Project",
    service: "Booking & payments",
    field: "Travel, Ghana",
    url: "https://westafricawander.com",
    status: "Live",
    year: "2026",
    stack: ["Next.js", "Appwrite", "Paystack", "MapLibre", "React Email", "Sentry"],
    desktop: shot(
      "waw-desktop-light.webp",
      "West Africa Wander home page on a laptop",
      1424,
      900,
      "waw-desktop-dark.webp",
    ),
    phone: shot(
      "waw-phone-light.webp",
      "West Africa Wander home page on a phone",
      780,
      1688,
      "waw-phone-dark.webp",
    ),
    problem:
      "Travellers needed to book a trip and pay for it in stages: a deposit to hold the place, instalments, then the balance.",
    built: [
      "Booking that holds a place on a trip once the deposit is in.",
      "Payment by mobile money, card, Apple Pay or bank transfer, through Paystack.",
      "Instalments and a balance, so a trip can be paid for over time.",
      "Trip maps, drawn with MapLibre.",
    ],
    result: todo("What changed for the company after launch, in your words or theirs"),
  },
  {
    slug: "craigtec-engineering",
    name: "Craigtec Engineering",
    client: "Craigtec Engineering",
    line: "A website and business dashboard for an electrical and security firm in Kumasi.",
    kind: "Project",
    service: "Website & dashboard",
    field: "Electrical & security, Kumasi",
    url: "https://craigtecengineering.com",
    status: "Live",
    year: "2026",
    stack: ["Next.js", "Postgres", "Drizzle", "Appwrite", "Azure Blob Storage", "React Email"],
    desktop: shot(
      "craigtec-desktop-light.webp",
      "Craigtec Engineering home page on a laptop",
      1424,
      900,
      "craigtec-desktop-dark.webp",
    ),
    phone: shot(
      "craigtec-phone-light.webp",
      "Craigtec Engineering home page on a phone",
      780,
      1688,
      "craigtec-phone-dark.webp",
    ),
    problem:
      "Many of the firm's clients are Ghanaians living in Europe. They needed a way to book a call and pay a quote without being in Kumasi.",
    built: [
      "A public website for the firm's electrical and security work.",
      "Call booking for clients abroad.",
      "Quotes that clients can open and pay online.",
      "A dashboard where the business runs its day to day.",
    ],
    result: todo("What the dashboard replaced, and what the firm said about it"),
  },
  {
    slug: "wittys-bite",
    name: "Witty's Bite",
    client: "Witty's Bite",
    line: "Office lunch ordering for one cook in Accra.",
    kind: "Project",
    service: "Lunch ordering",
    field: "Food, Accra",
    url: "https://wittysbite.com",
    status: "Live",
    year: "2026",
    stack: ["Next.js", "Appwrite", "TanStack Query", "React Hook Form", "Zod", "dnd kit"],
    desktop: shot(
      "wittys-desktop-light.webp",
      "Witty's Bite home page on a laptop",
      1424,
      900,
      "wittys-desktop-dark.webp",
    ),
    phone: shot(
      "wittys-phone-light.webp",
      "Witty's Bite home page on a phone",
      780,
      1688,
      "wittys-phone-dark.webp",
    ),
    photo: shot("wittys-bowl.webp", "A bowl of food from Witty's Bite", 736, 1051),
    problem: todo("How orders came in before the site, and what was hard about it"),
    built: [
      "Ordering built around one cook's kitchen and the offices that order lunch from it.",
      todo("The two or three things the site does that matter most"),
    ],
    result: todo("How the week runs for her now"),
  },
];

/** Older personal projects. Kept as a quiet list until Illona decides on them. */
export const EARLIER = [
  "JobSeeker",
  "Gift Genie",
  "Kanban",
  "Jammming",
  "Note-taking",
  "Portfolio v1",
];

export const projectBySlug = (slug?: string) => PROJECTS.find((p) => p.slug === slug);

export const nextProject = (slug: string) => {
  const i = PROJECTS.findIndex((p) => p.slug === slug);
  return PROJECTS[(i + 1) % PROJECTS.length];
};

/** The real booking options, from the live booking form. */
export const MEETING_TYPES = [
  {
    id: "project",
    label: "Talk about a project",
    duration: "60 min",
    who: "client",
    line: "You have a business and something you want built. We go through what you need and what it would take.",
  },
  {
    id: "discovery",
    label: "First call",
    duration: "30 min",
    who: "client",
    line: "You're not sure yet what you need. We find out together.",
  },
  {
    id: "mentorship",
    label: "Mentorship",
    duration: "45 min",
    who: "everyone",
    line: "Learning to code, stuck on a project, or want your work looked at.",
  },
  {
    id: "general",
    label: "Just to talk",
    duration: "30 min",
    who: "everyone",
    line: "Ideas, collaboration, or to say hi.",
  },
] as const;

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
];

export interface Cert {
  title: string;
  /** Who taught it, as the certificate shows it. */
  issuer: string;
  date: string;
  type: string;
  credential?: string;
  verifyLink: string;
  /** First page of the certificate, rendered from her own file. */
  image?: Shot;
  /** The certificate PDF itself, when one was uploaded in the dashboard. */
  file?: string;
}

const cert = (file: string, title: string, width: number, height: number): Shot => ({
  src: `/redesign/certs/${file}`,
  alt: `Certificate for ${title}, made out to Illona Addae`,
  width,
  height,
});

/**
 * Her certificates, copied from the live site's certifications table (newest
 * first, the order the live site uses). Images are the first page of each
 * certificate file she uploaded; three have no file yet.
 */
export const CERTS: Cert[] = [
  {
    title: "Learn Linux",
    issuer: "Boot.dev",
    date: "September 2026",
    type: "Course completion",
    credential: "2234490f-2d2d-4fea-90a9-575e6990781f",
    verifyLink: "https://www.boot.dev/certificates/2234490f-2d2d-4fea-90a9-575e6990781f",
    image: cert("linux.webp", "Learn Linux", 960, 587),
  },
  {
    title: "Intermediate Python",
    issuer: "DataCamp",
    date: "July 2026",
    type: "Course completion",
    verifyLink:
      "https://www.datacamp.com/completed/statement-of-accomplishment/course/fef4e33ce5d3a1978f913f14fd076454ef505018",
    image: cert("inter-python.webp", "Intermediate Python", 960, 555),
  },
  {
    title: "Introduction to Python",
    issuer: "DataCamp",
    date: "May 2026",
    type: "Course completion",
    credential: "0775eed6e648ff59f856a5066e254cab7da92f1f",
    verifyLink:
      "https://www.datacamp.com/completed/statement-of-accomplishment/course/0775eed6e648ff59f856a5066e254cab7da92f1f",
    image: cert("intro-python.webp", "Introduction to Python", 960, 555),
  },
  {
    title: "Introduction to AI",
    issuer: "Google, on Coursera",
    date: "May 2026",
    type: "Course completion",
    verifyLink: "https://coursera.org/share/85a0da3927f9fcbfa535495121155314",
    image: cert("intro-ai.webp", "Introduction to AI", 960, 742),
  },
  {
    title: "Practical Prompt Engineering",
    issuer: "Frontend Masters",
    date: "April 2026",
    type: "Course completion",
    credential: "82bb4aa395-QrhipoBEtR",
    verifyLink:
      "https://static.frontendmasters.com/ud/c/82bb4aa395/QrhipoBEtR/prompt-engineering.pdf",
    image: cert("prompt.webp", "Practical Prompt Engineering", 960, 679),
  },
  {
    title: "Full-Stack Engineer",
    issuer: "Codecademy",
    date: "2025",
    type: "Career path",
    verifyLink: "https://www.codecademy.com/profiles/illona",
  },
  {
    title: "Front-End Developer",
    issuer: "Scrimba",
    date: "2025",
    type: "Career path",
    verifyLink: "https://scrimba.com/certificate/illona",
  },
  {
    title: "AWS Cloud Practitioner",
    issuer: "Amazon Web Services",
    date: "December 2025",
    type: "Cloud certification",
    credential: "3747446a0ab449a9bf805a974a5dc19b",
    verifyLink: "https://www.credly.com/badges/87313eca-cc7a-4182-9044-6e098d74df0c/public_url",
    // Her certificate PDF from the dashboard's download link, as an image.
    image: cert("aws-cloud-practitioner.webp", "AWS Certified Cloud Practitioner", 960, 742),
  },
  {
    title: "The Hard Parts of Asynchronous JavaScript",
    issuer: "Frontend Masters",
    date: "2025",
    type: "Course completion",
    verifyLink:
      "https://static.frontendmasters.com/ud/c/cfdc15c3e7/mKwIKFRvDi/javascript-new-hard-parts.pdf",
    image: cert("async.webp", "The Hard Parts of Asynchronous JavaScript", 960, 679),
  },
  {
    title: "Learn React",
    issuer: "Scrimba",
    date: "2025",
    type: "Course completion",
    verifyLink: "https://scrimba.com/@iam-ILLONA:certs;cert2uNjfK9m1uP8HedfG5aMpqX4tjkSLG3Vkrt",
    image: cert("learn-react.webp", "Learn React", 679, 960),
  },
  {
    title: "Complete Intro to Web Development, v3",
    issuer: "Frontend Masters",
    date: "2024",
    type: "Course completion",
    verifyLink:
      "https://static.frontendmasters.com/ud/c/091103566d/yBlPKcpCER/web-development-v3.pdf",
    image: cert("web-dev-v3.webp", "Complete Intro to Web Development, v3", 960, 679),
  },
];
