/**
 * The storage scan (StorageCleanupTab.tsx): every URL the site refers to,
 * with where it comes from, and each uploaded file marked in use or orphaned.
 * No React here; the tab commits a whole scan at once.
 */
import { manageList } from "@/services/api/dataApi";
import type { MediaFile } from "@/services/api/storage";
import { readHeroImages, readPlatformLogoOverrides } from "@/services/api/settings";
import { IMAGES } from "@/utils/imageUrls";

export interface StorageFile {
  $id: string;
  name: string;
  sizeOriginal: number;
  mimeType: string;
  $createdAt: string;
  url: string;
  isOrphan: boolean;
  /** Where the file is referenced: "Projects", "Platform logos", … */
  usedIn: string[];
}

export interface PlatformEntry {
  name: string;
  currentUrl: string | null;
  /** custom: a saved override; bundled: the file the code ships; cdn: no local file. */
  source: "custom" | "bundled" | "cdn";
}

// Every field that can hold an uploaded file's URL. `fields` hold URLs (or
// arrays of them); `textFields` hold prose with URLs inside it. Files are
// matched by id anywhere in a reference, so prose is kept whole: a URL in
// any form (relative, scheme-less, upper case) still counts.
export const DB_COLLECTIONS: {
  id: string;
  label: string;
  fields: string[];
  textFields?: string[];
}[] = [
  { id: "projects", label: "Projects", fields: ["image", "screenshots"] },
  { id: "project_videos", label: "Project videos", fields: ["demoVideoUrl"] },
  {
    id: "certifications",
    label: "Certifications",
    fields: ["image", "previewImage", "platformIconUrl"],
  },
  { id: "education", label: "Education", fields: ["universityLogo", "logo"] },
  { id: "about", label: "About", fields: ["profileImage", "aboutPhoto", "resumeUrl"] },
  { id: "gallery", label: "Gallery", fields: ["src"] },
  // The editor inserts uploaded images into the body as ![Image](url).
  { id: "blog_posts", label: "Blog posts", fields: ["image"], textFields: ["content"] },
  { id: "journey", label: "Journey", fields: ["logo"] },
  { id: "testimonials", label: "Testimonials", fields: ["image"] },
  { id: "skills", label: "Skills", fields: ["icon"] },
];

/** Where a reference that isn't a collection row comes from. */
export const SOURCE = {
  code: "Site code",
  logos: "Platform logos",
  hero: "Hero images",
} as const;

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

export interface ScanResult {
  /** Each referenced URL (or prose holding URLs) and where it is used. */
  refs: Map<string, Set<string>>;
  errors: string[];
  overrides: Record<string, string> | null;
}

/**
 * Reads every reference: the site's own images, each collection, the platform
 * logos and the hero images. The settings are read as part of the scan, not
 * beforehand, so a file is never judged before every reference to it is
 * known. A failed read is a scan error, which blocks delete.
 */
export async function collectAllUrls(): Promise<ScanResult> {
  const refs = new Map<string, Set<string>>();
  const add = (url: unknown, source: string) => {
    if (!url) return;
    const key = String(url);
    const sources = refs.get(key) ?? new Set<string>();
    sources.add(source);
    refs.set(key, sources);
  };
  const errors: string[] = [];

  // Images the site's own code shows (defaults, fallbacks, bundled data).
  Object.values(IMAGES).forEach((u) => add(u, SOURCE.code));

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
      DB_COLLECTIONS.map(async ({ id, label, fields, textFields = [] }) => {
        try {
          const rows = await listCollectionRows(id);
          for (const doc of rows) {
            for (const field of fields) {
              const val = doc[field];
              if (!val) continue;
              if (Array.isArray(val)) val.forEach((v: unknown) => add(v, label));
              else add(val, label);
            }
            for (const field of textFields) {
              const text = doc[field];
              if (typeof text === "string" && text) add(text, label);
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${id}: ${msg}`);
        }
      }),
    ),
  ]);

  platformsWith(overrides ?? {}).forEach((p) => add(p.currentUrl, SOURCE.logos));
  Object.values(heroImages ?? {}).forEach((u) => add(u, SOURCE.hero));
  return { refs, errors, overrides };
}

/**
 * Each media file, in use when any reference holds its id. Matching is by
 * file id, which migrated files kept, so rows that still hold an Appwrite URL
 * count as using the Blob copy. Orphans first.
 */
export function markFiles(media: MediaFile[], refs: Map<string, Set<string>>): StorageFile[] {
  const order = [...DB_COLLECTIONS.map((c) => c.label), SOURCE.logos, SOURCE.hero, SOURCE.code];
  const mapped = media.map((f): StorageFile => {
    const usedIn = new Set<string>();
    for (const [ref, sources] of refs) {
      if (ref.includes(f.fileId)) sources.forEach((s) => usedIn.add(s));
    }
    return {
      $id: f.fileId,
      name: f.name,
      // Resized copies are deleted with the original, so count them as reclaimable too.
      sizeOriginal: f.size + f.variantBytes,
      mimeType: f.contentType || "application/octet-stream",
      $createdAt: f.createdAt || "",
      url: f.url,
      isOrphan: usedIn.size === 0,
      usedIn: [...usedIn].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    };
  });
  return mapped.sort((a, b) => (a.isOrphan === b.isOrphan ? 0 : a.isOrphan ? -1 : 1));
}
