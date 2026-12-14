import { describe, it, expect } from "vitest";
import type { Certification } from "@/types";
import { mapCertRows } from "./certsLive";

const PDF = "https://oceaniccodermedia.blob.core.windows.net/media/abc/frontend-path.pdf";
const row = (over: Partial<Certification> = {}): Certification => ({
  $id: "c1",
  title: "A certificate not in the bundled copy",
  issuer: "Scrimba",
  date: "December 2026",
  platform: "Scrimba",
  verifyLink: "https://scrimba.com/cert",
  ...over,
});

describe("mapCertRows", () => {
  it("shows a PDF's drawn first page and keeps the PDF to open", () => {
    const [c] = mapCertRows([
      row({
        image: PDF,
        previewImage: "https://oceaniccodermedia.blob.core.windows.net/media/def/p.webp",
        previewWidth: 1600,
        previewHeight: 1236,
        previewOf: PDF,
      }),
    ]);
    expect(c.image).toMatchObject({
      src: "https://oceaniccodermedia.blob.core.windows.net/media/def/p.webp",
      width: 1600,
      height: 1236,
    });
    expect(c.image?.alt).toMatch(/^Certificate for A certificate/);
    expect(c.file).toBe(PDF);
  });

  it("offers the PDF itself when it has no picture yet", () => {
    const [c] = mapCertRows([row({ image: PDF })]);
    expect(c.image).toBeUndefined();
    expect(c.file).toBe(PDF);
  });

  it("ignores a picture drawn from an earlier file", () => {
    const [c] = mapCertRows([
      row({ image: PDF, previewImage: "https://x/old.webp", previewOf: "https://x/old.pdf" }),
    ]);
    expect(c.image).toBeUndefined();
  });

  it("uses an uploaded image as it is", () => {
    const [c] = mapCertRows([row({ image: "https://x/cert.png" })]);
    expect(c.image?.src).toBe("https://x/cert.png");
    expect(c.file).toBeUndefined();
  });
});
