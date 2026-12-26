/**
 * The storage scan (StorageCleanupTab.tsx): every URL the site refers to,
 * with where it comes from, and each uploaded file marked in use or orphaned.
 * No React here; the tab commits a whole scan at once.
 */
import { manageList } from "@/services/api/dataApi";
import type { MediaFile } from "@/services/api/storage";
import { readHeroImages, readPlatformLogoOverrides } from "@/services/api/settings";
import { CODE_MEDIA_IDS } from "@/utils/codeMediaIds";
import { IMAGES } from "@/utils/imageUrls";

export interface StorageFile {
  $id: string;
  name: string;
  sizeOriginal: number;
  mimeType: string;
  $createdAt: string;
  url: string;
  isOrphan: boolean;
  /** Uploaded in the last day (or at an unknown time): left out of a bulk clean-up. */
  isRecent: boolean;
  /** Where the file is referenced: "Projects", "Platform logos", … */
  usedIn: string[];
}

export interface PlatformEntry {
  name: string;
  currentUrl: string | null;
  /** custom: a saved override; bundled: the file the code ships; cdn: no local file. */
  source: "custom" | "bundled" | "cdn";
}

/**
 * Every collection the admin can read (isCollection in api/shared/adminData.js)
 * is scanned whole: every string in every field, nested ones included. A
 * file is in use when any of them holds its id, so a new field or a URL in
 * prose can never make a live file look unused. Only the visitor counters
 * are left out: they hold visitor ids and counts, never a file.
 * storageScan.test.ts fails when a container is added to api/shared/cosmos.js
 * and not to one of these lists.
 */
export const SCANNED_COLLECTIONS: { id: string; label: string }[] = [
  { id: "projects", label: "Projects" },
  { id: "project_case_studies", label: "Case studies" },
  { id: "project_videos", label: "Project videos" },
  { id: "certifications", label: "Certifications" },
  { id: "education", label: "Education" },
  { id: "about", label: "About" },
  { id: "gallery", label: "Gallery" },
  { id: "blog_posts", label: "Blog posts" },
  { id: "journey", label: "Journey" },
  { id: "testimonials", label: "Testimonials" },
  { id: "skills", label: "Skills" },
  { id: "settings", label: "Settings" },
  { id: "comments", label: "Comments" },
  { id: "messages", label: "Messages" },
  { id: "project_inquiries", label: "Project inquiries" },
  { id: "bookings", label: "Bookings" },
  { id: "invoices", label: "Invoices" },
  { id: "payments", label: "Payments" },
  { id: "expenses", label: "Expenses" },
];

/** Visitor counters: ids and counts only, and the largest containers. */
export const SKIPPED_COLLECTIONS = ["blog_reactions", "blog_views", "site_views"];

/** Where a reference that isn't a collection row comes from. */
export const SOURCE = {
  code: "Site code",
  logos: "Platform logos",
  hero: "Hero images",
  drafts: "Unsaved forms",
} as const;

/** Every value this tab's sessionStorage holds: form drafts kept across a refresh. */
function sessionTexts(): string[] {
  try {
    return Array.from({ length: sessionStorage.length }, (_, i) => {
      const key = sessionStorage.key(i);
      return (key && sessionStorage.getItem(key)) || "";
    }).filter(Boolean);
  } catch {
    return [];
  }
}

export const ALL_PLATFORMS = [
  "Coursera",
  "Codecademy",
  "Scrimba",
  "AWS",
  "Frontend Masters",
  "Udemy",
  "LinkedIn Learning",
  "Google",
  "Microsoft",
  "Meta",
  "FreeCodeCamp",
];

// Same files as the defaults in utils/platformLogos.js.
const HARDCODED_URLS: Record<string, string> = {
  Codecademy: IMAGES.codecademy,
  Scrimba: IMAGES.scrimba,
  AWS: IMAGES.awsPlatform,
  "Frontend Masters": IMAGES.frontendMasters,
  Coursera: IMAGES.coursera,
};

/** Every platform with its logo: the saved override, else the bundled default. */
export function platformsWith(overrides: Record<string, string>): PlatformEntry[] {
  return ALL_PLATFORMS.map((name) => {
    // An empty override (a cleared upload) falls back to the bundled file.
    const custom = overrides[name];
    const bundled = HARDCODED_URLS[name];
    return {
      name,
      currentUrl: custom || bundled || null,
      source: custom ? "custom" : bundled ? "bundled" : "cdn",
    };
  });
}

/** "170.6 KB", "3.3 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Every row of a collection, with no limit: a partial read would make the
// files used by the missing rows look orphaned.
async function listCollectionRows(collection: string): Promise<Record<string, unknown>[]> {
  return (await manageList(collection)).documents;
}

/** Every string in a value, however deeply nested (arrays, objects, JSON text). */
export function stringsIn(value: unknown, out: string[] = [], depth = 0): string[] {
  if (typeof value === "string") {
    if (value) out.push(value);
  } else if (value && typeof value === "object") {
    // Past any real row's depth, keep the rest whole as text rather than drop it.
    if (depth >= 20) out.push(JSON.stringify(value));
    else
      for (const v of Array.isArray(value) ? value : Object.values(value)) {
        stringsIn(v, out, depth + 1);
      }
  }
  return out;
}

// Settings rows hold JSON text under a key; name the ones the dashboard edits.
// The links page's header photo and item pictures live in links_page.
const SETTING_SOURCE: Record<string, string> = {
  platform_logos: "Platform logos",
  hero_images: "Hero images",
  links_page: "Links page",
};

export interface ScanResult {
  /** For each place files are used ("Projects", "Site code"…), the text it holds. */
  refs: Map<string, string[]>;
  errors: string[];
  overrides: Record<string, string> | null;
}

/**
 * Reads every reference: the media ids the code links to, every collection,
 * the platform logos and the hero images. The settings are read as part of
 * the scan, not beforehand, so a file is never judged before every
 * reference to it is known. A failed read is a scan error, which blocks
 * delete.
 */
export async function collectAllUrls(): Promise<ScanResult> {
  const refs = new Map<string, string[]>();
  const add = (source: string, texts: string[]) => {
    if (texts.length === 0) return;
    const list = refs.get(source) ?? [];
    list.push(...texts);
    refs.set(source, list);
  };
  const errors: string[] = [];

  // Images the site's own code shows (defaults, fallbacks, bundled data).
  add(SOURCE.code, [...CODE_MEDIA_IDS, ...Object.values(IMAGES)]);
  // A form left open (a draft) may hold a file it hasn't saved yet.
  add(SOURCE.drafts, sessionTexts());

  const readSetting = async <T>(label: string, read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${label}: ${msg}`);
      return null;
    }
  };

  const [overrides, heroImages] = await Promise.all([
    readSetting("platform logos", readPlatformLogoOverrides),
    readSetting("hero images", readHeroImages),
    Promise.allSettled(
      SCANNED_COLLECTIONS.map(async ({ id, label }) => {
        try {
          const rows = await listCollectionRows(id);
          for (const row of rows) {
            const key = id === "settings" && typeof row.key === "string" ? row.key : "";
            add(SETTING_SOURCE[key] ?? label, stringsIn(row));
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${id}: ${msg}`);
        }
      }),
    ),
  ]);

  add(
    SOURCE.logos,
    platformsWith(overrides ?? {}).flatMap((p) => (p.currentUrl ? [p.currentUrl] : [])),
  );
  add(SOURCE.hero, stringsIn(heroImages ?? {}));
  return { refs, errors, overrides };
}

/** Files this new are never cleaned up in bulk: a form may still be open on one. */
export const RECENT_MS = 24 * 60 * 60 * 1000;

/**
 * Each media file, in use when any reference holds its id. Matching is by
 * file id, which migrated files kept, so rows that still hold an Appwrite URL
 * count as using the Blob copy. Orphans first.
 */
export function markFiles(
  media: MediaFile[],
  refs: Map<string, string[]>,
  now = Date.now(),
): StorageFile[] {
  const order = [
    ...SCANNED_COLLECTIONS.map((c) => c.label),
    SOURCE.logos,
    SOURCE.hero,
    SETTING_SOURCE.links_page,
    SOURCE.drafts,
    SOURCE.code,
  ];
  // One block of text per source, so each file costs one search per source.
  const haystacks = [...refs].map(([source, texts]) => [source, texts.join("\n")] as const);
  const mapped = media.map((f): StorageFile => {
    const usedIn = haystacks.filter(([, text]) => text.includes(f.fileId)).map(([s]) => s);
    const created = f.createdAt ? Date.parse(f.createdAt) : NaN;
    return {
      $id: f.fileId,
      name: f.name,
      // Resized copies are deleted with the original, so count them as reclaimable too.
      sizeOriginal: f.size + f.variantBytes,
      mimeType: f.contentType || "application/octet-stream",
      $createdAt: f.createdAt || "",
      url: f.url,
      isOrphan: usedIn.length === 0,
      // An unknown upload time counts as new, so a bulk clean-up skips it.
      isRecent: !Number.isFinite(created) || now - created < RECENT_MS,
      usedIn: usedIn.sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    };
  });
  return mapped.sort((a, b) => (a.isOrphan === b.isOrphan ? 0 : a.isOrphan ? -1 : 1));
}
