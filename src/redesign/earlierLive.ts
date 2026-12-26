import { useMemo } from "react";
import { mergeEarlier, useLiveRows } from "./projectsLive";

/**
 * Illona's personal projects (Personal projects on the page), from the dashboard's Projects
 * tab. The names and one-line summaries below are shortened from her own
 * descriptions there (copied 2026-12-11); on the live site the dashboard's
 * current links and screenshots replace the copies, matched by id, and a
 * project marked "personal" there is added (projectsLive.ts).
 */
export interface EarlierProject {
  id: string;
  name: string;
  line: string;
  year?: string;
  stack: string[];
  liveUrl?: string;
  codeUrl?: string;
  image?: string;
  inProgress?: boolean;
}

const MEDIA = "https://oceaniccodermedia.blob.core.windows.net/media";

/** Also the chat assistant's list when the dashboard can't be reached (chat/knowledge.ts). */
export const EARLIER_SNAPSHOT: EarlierProject[] = [
  {
    id: "6a8adedc0037bc37e8b7",
    name: "JobSeeker",
    line: "Finds live roles, scores each one against a profile, writes a tailored letter, fills in the form and reads the replies.",
    year: "2026",
    stack: ["Python", "React", "Playwright"],
    // Runs on her own computer now, so there is no site to visit.
    codeUrl: "https://github.com/illonaaddae/Job_Seeker",
    image: "/redesign/jobseeker.webp",
    inProgress: true,
  },
  {
    id: "69e29c5b0039b45d8a15",
    name: "Gift Genie",
    line: "A conversational AI app that suggests gifts from the person, the occasion and your limits.",
    year: "2026",
    stack: ["JavaScript", "OpenAI API", "Netlify Edge Functions"],
    liveUrl: "https://gini-web-app.netlify.app/",
    codeUrl: "https://github.com/illonaaddae/gini-app",
    image: `${MEDIA}/69e29c4c0021582ca198/screen-shot-2026-04-17-at-20-46-45.png`,
  },
  {
    id: "699307580035a7842c1a",
    name: "Kanban",
    line: "Boards and tasks for organising work the Kanban way, with drag and drop.",
    year: "2026",
    stack: ["React", "TypeScript", "Appwrite"],
    liveUrl: "https://kanban-task-management-web-app-lab.netlify.app",
    codeUrl: "https://github.com/illonaaddae/kanban-task-management-web-app",
    image: `${MEDIA}/6993067b0035b3c8b08a/preview.jpg`,
  },
  {
    id: "694ab01e0013dbe9d43e",
    name: "Jammming",
    line: "Search Spotify, build a playlist and save it straight to your Spotify account.",
    year: "2026",
    stack: ["React", "Spotify Web API", "OAuth 2.0"],
    liveUrl: "https://jammming-six-kappa.vercel.app/",
    codeUrl: "https://github.com/illonaaddae/jammming",
    image: `${MEDIA}/694ab00d002790ad9ae3/jamming.png`,
  },
  {
    id: "694a6c36001e3c3bd50b",
    name: "Note-taking app",
    line: "Notes with cloud sync, tags, archiving and live search, in plain JavaScript.",
    year: "2026",
    stack: ["JavaScript", "Appwrite", "Google OAuth"],
    liveUrl: "https://note-taking-web-app-beta.vercel.app/",
    codeUrl: "https://github.com/illonaaddae/Note-taking-web-app",
    image: `${MEDIA}/694a6af5001bdfefaa0e/desktop-search-light-2.png`,
  },
  {
    id: "69488a620009db77c9fb",
    name: "Portfolio v1",
    line: "My first portfolio, in plain HTML, CSS and JavaScript.",
    stack: ["HTML", "CSS", "JavaScript"],
    liveUrl: "https://oceaniccodes.netlify.app/",
    // Its repo answers 404 (private or renamed), so no Code link.
    image: `${MEDIA}/6948881100314d1075c6/img-5268.jpeg`,
  },
];

/** The copies above, brought up to date by the dashboard once it answers. */
export function useEarlierProjects(): EarlierProject[] {
  const { rows } = useLiveRows();
  return useMemo(() => mergeEarlier(EARLIER_SNAPSHOT, rows), [rows]);
}
