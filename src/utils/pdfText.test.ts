import { describe, it, expect, vi, beforeEach } from "vitest";

const getDocument = vi.fn();
vi.mock("pdfjs-dist", () => ({ getDocument, GlobalWorkerOptions: { workerSrc: "" } }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "/pdf.worker.js" }));

const { readPdfText, NoPdfText, NotAPdf } = await import("./pdfText");

type Item = { str: string; hasEOL: boolean };
function pdfWith(pages: { items: Item[]; links?: string[] }[]) {
  const destroy = vi.fn();
  getDocument.mockReturnValue({
    destroy,
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (n: number) => ({
        getTextContent: async () => ({ items: pages[n - 1].items }),
        getAnnotations: async () =>
          (pages[n - 1].links ?? []).map((url) => ({ subtype: "Link", url })),
      }),
    }),
  });
  return destroy;
}
const line = (str: string): Item[] => [{ str, hasEOL: true }];
const pdf = (name = "cv.pdf", type = "application/pdf") => new File(["%PDF-1.7"], name, { type });
const LONG = "Ama Mensah, Software Engineer, building booking systems for clinics.";

beforeEach(() => getDocument.mockReset());

describe("readPdfText", () => {
  it("joins words on a line, lines with breaks and pages with a blank line", async () => {
    const destroy = pdfWith([
      { items: [{ str: "Ama", hasEOL: false }, { str: "Mensah", hasEOL: true }, ...line(LONG)] },
      { items: line("PROJECTS") },
    ]);
    expect(await readPdfText(pdf())).toBe(`Ama Mensah\n${LONG}\n\nPROJECTS`);
    expect(destroy).toHaveBeenCalled();
  });

  it("adds each link's address on its own line, once", async () => {
    pdfWith([
      { items: line(LONG), links: ["https://github.com/ama-m", "https://github.com/ama-m"] },
      { items: line("More"), links: ["https://linkedin.com/in/ama-m"] },
    ]);
    expect(await readPdfText(pdf())).toBe(
      `${LONG}\n\nMore\nhttps://github.com/ama-m\nhttps://linkedin.com/in/ama-m`,
    );
  });

  it("says when a PDF has no text to read", async () => {
    pdfWith([{ items: line("  "), links: ["https://github.com/ama-m"] }]);
    await expect(readPdfText(pdf())).rejects.toBeInstanceOf(NoPdfText);
  });

  it("says plainly when pdf.js can't open the file, and frees it", async () => {
    const destroy = vi.fn();
    getDocument.mockReturnValue({
      destroy,
      promise: Promise.reject(new Error("Invalid PDF structure.")),
    });
    await expect(readPdfText(pdf())).rejects.toThrow(
      "Couldn't read that PDF. It may be damaged or have a password.",
    );
    expect(destroy).toHaveBeenCalled();
  });

  it("refuses a file that isn't a PDF before loading pdf.js", async () => {
    await expect(readPdfText(pdf("cv.docx", "application/msword"))).rejects.toBeInstanceOf(NotAPdf);
    expect(getDocument).not.toHaveBeenCalled();
  });

  it("takes a .pdf file whose type the browser left blank", async () => {
    pdfWith([{ items: line(LONG) }]);
    expect(await readPdfText(pdf("cv.PDF", ""))).toBe(LONG);
  });
});
