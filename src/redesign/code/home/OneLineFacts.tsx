import { useState } from "react";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { getPlatformLogo } from "@/utils/platformLogos";
import { useCertsLive } from "../../certsLive";
import { issuerLabel, logoPlatform } from "../../issuers";

/** Issuer names as a reader knows them ("Google, on Coursera" is Google). */
const issuerName = (issuer: string) => issuerLabel(issuer.split(",")[0]);
/** The two names a recruiter knows best go first; the rest keep the certificates' order. */
const FIRST = ["Amazon Web Services", "Google"];

const rank = (issuer: string) => FIRST.indexOf(issuer) + 1 || FIRST.length + 1;

/** The issuer's logo on a white chip, from the live site's logo map; initials if it fails. */
function Logo({ issuer, inline }: { issuer: string; inline?: boolean }) {
  const info = getPlatformLogo(logoPlatform(issuer));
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
        {...mediaImageProps(src, "24px")}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed((n) => n + 1)}
      />
    </span>
  );
}

/**
 * One-line facts (her-picks 9, Mobbin's two-tone sentence): the credential she
 * holds and how many more she has, then the newest course in grey, then the
 * logos of everyone she has a certificate from. Where she works is already in
 * the opening, so it isn't repeated here. Everything comes from the
 * certificates list in the dashboard, so a new certificate shows up here.
 */
export default function OneLineFacts() {
  const certs = useCertsLive();
  const aws = certs.find((c) => c.issuer === "Amazon Web Services");
  const latest = certs[0];
  const others = certs.length - (aws ? 1 : 0);
  const issuers = [...new Set(certs.map((c) => issuerName(c.issuer)))].sort(
    (a, b) => rank(a) - rank(b),
  );

  return (
    <section className="wrap hs-facts" aria-labelledby="hs-facts-title">
      <h2 id="hs-facts-title" className="sr-only">
        What I&rsquo;ve trained in
      </h2>
      <p className="hs-two-tone">
        {aws ? (
          <>
            <Logo issuer="Amazon Web Services" inline />
            AWS&nbsp;Certified Cloud&nbsp;Practitioner
            {others > 0 ? `, and ${others} more courses and certificates. ` : ". "}
          </>
        ) : (
          `${certs.length} courses and certificates. `
        )}
        {latest && latest !== aws && (
          <span className="muted">
            Newest: {latest.title}, from {issuerName(latest.issuer)}, {latest.date}.
          </span>
        )}
      </p>

      <div className="hs-issuers">
        <p className="hs-issuers-label muted" id="hs-issuers-label">
          Certificates from
        </p>
        <ul aria-labelledby="hs-issuers-label">
          {issuers.map((issuer) => (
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
