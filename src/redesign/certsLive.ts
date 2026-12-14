import { useEffect, useState } from "react";
import { getCertifications } from "@/services/api/certifications";
import type { Certification } from "@/types";
import { CERTS, type Cert, type Shot } from "./data";
import { isPdfUrl } from "@/utils/pdfPreview";

/**
 * The certificates from the dashboard's Certifications tab, newest first, so
 * a certificate added there shows on the new site without a code change.
 * CERTS in data.ts is the copy used until the list arrives, and in local dev,
 * where /api isn't served. A live row with the same title as a copied one
 * reuses the copy's object, which keeps its rendered certificate image.
 */
let cache: Cert[] | null = null;
let pending: Promise<Cert[]> | null = null;

const byTitle = new Map(CERTS.map((c) => [c.title.trim().toLowerCase(), c]));

// Certificates are landscape A4 or close to it; used until an upload's own
// size is known (the browser then keeps the image's real shape).
const LANDSCAPE = { width: 1600, height: 1131 };

/** The picture the dashboard holds for a row: a PDF's drawn first page, or the image itself. */
function uploadedShot(r: Certification): Shot | undefined {
  const alt = `Certificate for ${r.title.trim()}, made out to Illona Addae`;
  const image = r.image?.trim();
  if (!image) return undefined;
  if (isPdfUrl(image)) {
    if (!r.previewImage || r.previewOf !== image) return undefined;
    return {
      src: r.previewImage,
      alt,
      width: r.previewWidth || LANDSCAPE.width,
      height: r.previewHeight || LANDSCAPE.height,
    };
  }
  return { src: image, alt, ...LANDSCAPE };
}

/** Maps dashboard rows to site certificates, reusing the copy in CERTS where it matches. */
export function mapCertRows(rows: Certification[]): Cert[] {
  return rows.map((r): Cert => {
    const uploaded = uploadedShot(r);
    const file = isPdfUrl(r.image) ? r.image?.trim() : undefined;
    // The dashboard can save stray spaces (" Scrimba"), which miss the logo map.
    const issuer = r.issuer.trim();
    const copy = byTitle.get(r.title.trim().toLowerCase());
    if (
      copy &&
      copy.issuer === issuer &&
      copy.date === r.date &&
      copy.verifyLink === (r.verifyLink ?? "") &&
      (copy.image || !uploaded)
    )
      return file ? { ...copy, file } : copy;
    return {
      title: r.title,
      issuer,
      date: r.date,
      type: r.certificationType ?? copy?.type ?? "",
      credential: r.credential ?? copy?.credential,
      verifyLink: r.verifyLink ?? copy?.verifyLink ?? "",
      // A file uploaded in the dashboard fills in where the copy has none.
      image: uploaded ?? copy?.image,
      file,
    };
  });
}

function load(): Promise<Cert[]> {
  pending ??= getCertifications()
    .then((rows) => {
      const list = mapCertRows(rows);
      cache = list.length ? list : CERTS;
      return cache;
    })
    .catch(() => {
      // Keep the copy; let a later page view try again.
      pending = null;
      return CERTS;
    });
  return pending;
}

export function useCertsLive(): Cert[] {
  const [certs, setCerts] = useState<Cert[]>(cache ?? CERTS);
  useEffect(() => {
    let alive = true;
    void load().then((list) => {
      if (alive) setCerts(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return certs;
}
