import { lazy, Suspense } from "react";
import type { Journey } from "@/types";
import LatestWriting from "./LatestWriting";
import OneLineFacts from "./OneLineFacts";
import { useNear } from "./useNear";

/* The skill icons come from a large icon map, so the rail is its own chunk. */
const SkillsRail = lazy(() => import("./SkillsRail"));

/** Chip-shaped placeholders while the rail's chunk loads. */
function RailSkeleton() {
  return (
    <div className="hs-skeleton" aria-hidden="true">
      <div className="hs-skeleton-rail">
        {[88, 84, 120, 132, 150, 104].map((w, i) => (
          <span key={i} style={{ width: w }} />
        ))}
      </div>
      <div className="hs-skeleton-chips">
        {[72, 96, 64, 110, 80, 90, 70].map((w, i) => (
          <span key={i} style={{ width: w }} />
        ))}
      </div>
    </div>
  );
}

function Skills() {
  const { ref, near } = useNear<HTMLElement>("600px");
  return (
    <section className="hs-skills" aria-labelledby="hs-skills-title" ref={ref}>
      <div className="wrap">
        <div className="hs-head">
          <h2 id="hs-skills-title">What I work with.</h2>
          <p className="muted">The languages, frameworks and tools I use, kept current.</p>
        </div>
        {near ? (
          <Suspense fallback={<RailSkeleton />}>
            <SkillsRail />
          </Suspense>
        ) : (
          <RailSkeleton />
        )}
      </div>
    </section>
  );
}

/**
 * The home page between Projects and "Say hello.": one line of facts, the
 * skills rail and the latest post. All three read the dashboard (the facts
 * also read the certificates list), with snapshot copies as fallbacks.
 *
 * `career` is the live Career Journey list CodeHome already loads; without
 * it, the snapshot copy is used.
 */
export default function HomeSections({ career }: { career?: Journey[] }) {
  return (
    <>
      <OneLineFacts career={career} />
      <Skills />
      <LatestWriting />
    </>
  );
}
