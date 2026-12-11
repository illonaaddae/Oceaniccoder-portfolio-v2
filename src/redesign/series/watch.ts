/** Remembers the last episode a visitor opened, for "Previously on". */
const KEY = "oc-rd-last-episode";

export function lastWatched(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function markWatched(slug: string) {
  try {
    localStorage.setItem(KEY, slug);
  } catch {
    // Private mode: nothing to remember.
  }
}
