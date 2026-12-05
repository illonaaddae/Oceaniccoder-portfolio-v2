// Reads the text of a PDF in the browser for the CV import. pdf.js is loaded
// only here, on demand, so it never weighs on the rest of the admin. The file
// is never uploaded: only its text goes to the server.

/** The PDF has no text layer, such as a scan. */
export class NoPdfText extends Error {
  constructor() {
    super(
      "This PDF has no text to read. Fill it in yourself, or export the CV as a PDF from Word or Docs.",
    );
    this.name = "NoPdfText";
  }
}

/** The file isn't a PDF. */
export class NotAPdf extends Error {
  constructor() {
    super("Choose a PDF file.");
    this.name = "NotAPdf";
  }
}

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 10;
// Fewer readable characters than this is a scan or an empty page.
const MIN_TEXT = 50;

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/**
 * The PDF's text: words on a line joined with spaces, lines with breaks,
 * pages with a blank line. Link addresses, which sit behind link text in a
 * PDF, follow on their own lines so the server can pick them out.
 */
export async function readPdfText(file: File): Promise<string> {
  if (!isPdf(file)) throw new NotAPdf();
  if (file.size > MAX_BYTES) throw new Error("That PDF is over 10 MB. Choose a smaller one.");
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await new Response(file).arrayBuffer());
  // pdf.js 6 has no eval path (isEvalSupported is gone) and runs no PDF scripts here.
  const task = pdfjs.getDocument({ data });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    // Freeing it must not hide the reason the owner sees.
    try {
      await task.destroy();
    } catch {
      // Already the worse failure; the owner sees the one below.
    }
    throw new Error("Couldn't read that PDF. It may be damaged or have a password.");
  }
  try {
    const pages: string[] = [];
    const links: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items)
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      pages.push(
        text
          .split("\n")
          .map((l) => l.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join("\n"),
      );
      for (const a of await page.getAnnotations())
        if (a.subtype === "Link" && typeof a.url === "string" && !links.includes(a.url))
          links.push(a.url);
    }
    const body = pages.filter(Boolean).join("\n\n");
    if (body.replace(/\s/g, "").length < MIN_TEXT) throw new NoPdfText();
    return [body, ...links].join("\n");
  } finally {
    void task.destroy();
  }
}
