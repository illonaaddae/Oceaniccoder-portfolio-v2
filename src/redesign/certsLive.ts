import { useEffect, useState } from "react";
import { getCertifications } from "@/services/api/certifications";
import type { Certification } from "@/types";
import { CERTS, type Cert } from "./data";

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

/** Maps dashboard rows to site certificates, reusing the copy in CERTS where it matches. */
export function mapCertRows(rows: Certification[]): Cert[] {
  return rows.map((r): Cert => {
    // The dashboard can save stray spaces (" Scrimba"), which miss the logo map.
    const issuer = r.issuer.trim();
    const copy = byTitle.get(r.title.trim().toLowerCase());
    if (
      copy &&
      copy.issuer === issuer &&
      copy.date === r.date &&
      copy.verifyLink === (r.verifyLink ?? "")
    )
      return copy;
    return {
      title: r.title,
      issuer,
      date: r.date,
      type: r.certificationType ?? copy?.type ?? "",
      credential: r.credential ?? copy?.credential,
      verifyLink: r.verifyLink ?? copy?.verifyLink ?? "",
      image: copy?.image,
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
