import type { LiveRow } from "./projectsLive";

/**
 * Local preview only (`?sample` on the dev server): made-up dashboard rows so
 * the Projects page can be seen with many projects. Never used in a build.
 * The images are existing screenshots from her media container.
 */
const MEDIA = "https://oceaniccodermedia.blob.core.windows.net/media";
const IMAGES = [
  `${MEDIA}/6a8adeba00101ae618de/dashboard.webp`,
  `${MEDIA}/69e29c4c0021582ca198/screen-shot-2026-04-17-at-20-46-45.png`,
  `${MEDIA}/6993067b0035b3c8b08a/preview.jpg`,
  `${MEDIA}/694ab00d002790ad9ae3/jamming.png`,
  `${MEDIA}/694a6af5001bdfefaa0e/desktop-search-light-2.png`,
];
const CATEGORIES = ["Web App", "Mobile App", "Full Stack", "Frontend", "Backend", "Other"];
const STACKS = [["React", "TypeScript"], ["Flutter"], ["Next.js", "Postgres"], ["Vue"]];

export function sampleRows(): LiveRow[] {
  const rows: LiveRow[] = [];
  for (let n = 1; n <= 9; n++) {
    rows.push({
      $id: `sample-client-${n}`,
      kind: "client",
      title: `Sample client project ${n}`,
      description:
        n % 3 === 0 ? undefined : "Sample text to show the layout. Nothing on this tile is real.",
      category: n % 4 === 0 ? undefined : CATEGORIES[n % CATEGORIES.length],
      technologies: STACKS[n % STACKS.length],
      year: "2027",
      // Every fourth one has no image, to show that case too.
      image: n % 4 === 0 ? undefined : IMAGES[n % IMAGES.length],
      liveUrl: n % 2 ? "https://example.com" : undefined,
      status: n === 2 ? "In Progress" : "Completed",
      $createdAt: `2027-01-${String(n).padStart(2, "0")}`,
    });
  }
  // A draft, which must not show.
  rows.push({
    $id: "sample-draft",
    kind: "client",
    title: "Sample draft (hidden)",
    status: "draft",
  });
  for (let n = 1; n <= 14; n++) {
    rows.push({
      $id: `sample-personal-${n}`,
      kind: "personal",
      title: `Sample personal project ${n}`,
      description: "Sample text to show the layout.",
      technologies: STACKS[n % STACKS.length],
      year: "2027",
      image: n % 5 === 0 ? undefined : IMAGES[n % IMAGES.length],
      liveUrl: "https://example.com",
      githubUrl: n % 2 ? "https://github.com/example/sample" : undefined,
      status: n === 1 ? "In Progress" : "Completed",
      $createdAt: `2027-02-${String(n).padStart(2, "0")}`,
    });
  }
  return rows;
}
