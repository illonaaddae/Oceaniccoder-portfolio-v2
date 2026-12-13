/**
 * Where the site lives. It was built at /new/code beside the old site and now
 * sits at the root, so every page link goes through here.
 */
export const SITE: string = "";

/** A page's address: "/" for the home page, otherwise SITE + "/" + the rest. */
export function sitePath(rest = ""): string {
  const tail = rest.replace(/^\/+/, "");
  return tail ? `${SITE}/${tail}` : SITE || "/";
}
