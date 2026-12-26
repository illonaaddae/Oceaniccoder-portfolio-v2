import { mediaImageProps } from "@/utils/imageOptimizer";
import { PERSON } from "../data";
import type { LinkHeader } from "./model";

/**
 * Her photo, name, role and bio, in one of two styles: a round photo above
 * the name ("round"), or the photo across the top of the page fading into it
 * ("hero"). Both use her uploaded photo, else the site headshot. The photo's
 * alt is empty: the h1 under it already says her name.
 */
export function LinksProfile({ header, bio }: { header: LinkHeader; bio: string }) {
  const src = header.photoUrl || PERSON.photos.headshot;
  const hero = header.style === "hero";
  return (
    <div className={hero ? "lk-profile lk-profile-hero" : "lk-profile"}>
      {hero ? (
        <div className="lk-hero-media">
          <img
            className="lk-hero-photo"
            src={src}
            {...mediaImageProps(src, "(max-width: 440px) 100vw, 440px")}
            alt=""
            width={440}
            height={440}
            fetchPriority="high"
            decoding="async"
          />
        </div>
      ) : (
        <img
          className="lk-avatar"
          src={src}
          {...mediaImageProps(src, "104px")}
          alt=""
          width={104}
          height={104}
          fetchPriority="high"
          decoding="async"
        />
      )}
      <h1 className="lk-name">{PERSON.name}</h1>
      <p className="lk-role">{`${PERSON.role} · ${PERSON.city}`}</p>
      {bio && <p className="lk-bio">{bio}</p>}
    </div>
  );
}

/**
 * The round layout's shape while the saved page loads, so a saved hero header
 * doesn't swap in over a round photo. Screen readers still get the one h1.
 */
export function LinksProfileSkeleton() {
  return (
    <div className="lk-profile lk-profile-skeleton" aria-busy="true">
      <span className="lk-skel lk-skel-avatar" aria-hidden="true" />
      <h1 className="sr-only">{PERSON.name}</h1>
      <span className="lk-skel lk-skel-name" aria-hidden="true" />
      <span className="lk-skel lk-skel-role" aria-hidden="true" />
      <span className="lk-skel lk-skel-bio" aria-hidden="true" />
      <span className="lk-skel lk-skel-bio lk-skel-bio-short" aria-hidden="true" />
    </div>
  );
}
