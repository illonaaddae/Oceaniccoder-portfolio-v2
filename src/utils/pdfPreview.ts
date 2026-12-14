// The first page of a PDF as a WebP, drawn in the browser with pdf.js, so a
// certificate uploaded as a PDF still has a picture for the site's hover
// stack and its "See the certificate" view. pdf.js loads only here, on demand.

const TIMEOUT_MS = 20000;
const MAX_BYTES = 10 * 1024 * 1024;
/** Wide enough for the site's full-size view; the media function makes smaller copies. */
const WIDTH = 1600;

export const isPdfUrl = (url: string | undefined | null): boolean =>
  !!url && /\.pdf(?:$|[?#])/i.test(url.trim());

export interface PdfPreview {
  file: File;
  width: number;
  height: number;
}

/** Draws page 1 of the PDF at `url` (which must allow this site to read it). */
export async function pdfFirstPage(url: string, name = "certificate"): Promise<PdfPreview> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Couldn't open the PDF (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new Error("That PDF is over 10 MB.");

  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: WIDTH / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.86),
    );
    if (!blob) throw new Error("Couldn't draw the PDF.");
    const file = new File([blob], `${name}-preview.webp`, { type: "image/webp" });
    return { file, width: canvas.width, height: canvas.height };
  } finally {
    await task.destroy().catch(() => {});
  }
}
