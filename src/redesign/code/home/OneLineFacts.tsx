import { useState } from "react";
import { getPlatformLogo } from "@/utils/platformLogos";
import type { Journey } from "@/types";
import { CERTS } from "../../data";
import snapshot from "../../aboutSnapshot.json";

/** Issuer names as a reader knows them ("Google, on Coursera" is Google). */
const issuerName = (issuer: string) => issuer.split(",")[0].trim();
/** The name the live site's logo map uses for an issuer. */
const PLATFORM: Record<string, string> = { "Amazon Web Services": "AWS" };
/** The two names a recruiter knows best go first; the rest keep the certificates' order. */
const FIRST = ["Amazon Web Services", "Google"];

const ISSUERS = [...new Set(CERTS.map((c) => issuerName(c.issuer)))].sort(
  (a, b) => (FIRST.indexOf(a) + 1 || FIRST.length + 1) - (FIRST.indexOf(b) + 1 || FIRST.length + 1),
);

const LATEST = CERTS[0];
const SNAPSHOT_CAREER = [...(snapshot.journey as Journey[])].sort(
  (a, b) => (a.order ?? 99) - (b.order ?? 99),
);

/** The issuer's logo on a white chip, from the live site's logo map; initials if it fails. */
function Logo({ issuer, inline }: { issuer: string; inline?: boolean }) {
  const info = getPlatformLogo(PLATFORM[issuer] ?? issuer);
  const sources = [info.local, info.cdn].filter(Boolean) as string[];
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  const cls = inline ? "hs-logo hs-logo-inline" : "hs-logo";
  if (!src) {
    return (
      <span className={`${cls} mono`} aria-hidden="true">
        {info.fallback}
      </span>
    );
  }
  return (
    <span className={cls} aria-hidden="true">
      {/* onError is a load fallback, not a user interaction. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed((n) => n + 1)}
      />
    </span>
  );
}

/**
 * One-line facts (her-picks 9, Mobbin's two-tone sentence): who she works
 * for and the credential she holds, then the newest course in grey, then the
 * logos of everyone she has a certificate from. Every word comes from the
 * Career Journey tab and the certificates list.
 */
export default function OneLineFacts({ career }: { career?: Journey[] }) {
  const now = (career?.length ? career : SNAPSHOT_CAREER)[0];
  const aws = CERTS.find((c) => c.issuer === "Amazon Web Services");

  return (
    <section className="wrap hs-facts" aria-labelledby="hs-facts-title">
      <h2 id="hs-facts-title" className="sr-only">
        Where I work and what I&rsquo;ve trained in
      </h2>
      <p className="hs-two-tone">
        {now && (
          <>
            {now.role} at {now.company}
            {aws ? ", and an " : ". "}
          </>
        )}
        {aws && (
          <>
            <Logo issuer="Amazon Web Services" inline />
            AWS&nbsp;Certified Cloud&nbsp;Practitioner.{" "}
          </>
        )}
        {LATEST && (
          <span className="muted">
            Newest course: {LATEST.title}, from {issuerName(LATEST.issuer)}, {LATEST.date}.
          </span>
        )}
      </p>

      <div className="hs-issuers">
        <p className="hs-issuers-label muted" id="hs-issuers-label">
          Certificates from
        </p>
        <ul aria-labelledby="hs-issuers-label">
          {ISSUERS.map((issuer) => (
            <li key={issuer}>
              <Logo issuer={issuer} />
              <span>{issuer}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
