/**
 * index.html carries the home page's description and link-preview tags for
 * crawlers that don't run scripts, each marked data-static-head. Once the app
 * runs, each page sets its own (src/redesign/PageMeta.tsx), so these go
 * first: otherwise every page after home would show two descriptions.
 */
export function dropStaticHead(doc: typeof document = document): void {
  doc.head.querySelectorAll("[data-static-head]").forEach((el) => el.remove());
}
