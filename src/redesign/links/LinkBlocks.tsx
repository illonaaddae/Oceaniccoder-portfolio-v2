import { useEffect, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuChevronRight, LuMessageCircle } from "react-icons/lu";
import { COLLECTIONS } from "@/services/api/collections";
import { listRows } from "@/services/api/dataApi";
import type { BlogPost } from "@/types";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { sitePath } from "../base";
import { PROJECTS, type Shot } from "../data";
import { useShotSrc } from "../shared";

/** Opens the message sheet. */
export function MessageBlock({
  title,
  onMessage,
}: {
  title: string;
  onMessage: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button type="button" className="lk-card lk-card-button" onClick={onMessage}>
      <span className="lk-tile" aria-hidden="true">
        <LuMessageCircle focusable="false" />
      </span>
      <span className="lk-card-text">
        <span className="lk-card-title">{title}</span>
      </span>
      <LuChevronRight className="lk-go" aria-hidden="true" focusable="false" />
    </button>
  );
}

type Newest = { state: "loading" } | { state: "none" } | { state: "post"; post: BlogPost };

/**
 * The newest published post: /api/data leaves drafts out on the server
 * (publicData.js), so one row is enough. A failed read or no post hides the
 * block. /api/data has no field list for blog posts, so the row comes whole.
 */
function useNewestPost(): Newest {
  const [newest, setNewest] = useState<Newest>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    listRows<BlogPost>(COLLECTIONS.BLOG_POSTS, { orderBy: "publishedAt", dir: "desc", limit: 1 })
      .then(({ documents }) => {
        const post = documents.find((p) => p.published !== false && p.title && p.slug);
        if (alive) setNewest(post ? { state: "post", post } : { state: "none" });
      })
      .catch(() => {
        if (alive) setNewest({ state: "none" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return newest;
}

const day = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.valueOf())
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(
        d,
      )
    : "";
};

export function BlogBlock({ title }: { title: string }) {
  const newest = useNewestPost();
  if (newest.state === "none") return null;
  const head = (
    <div className="lk-h2row">
      <h2 className="lk-h2">{title}</h2>
      <Link to={sitePath("blog")} className="lk-all">
        All posts
      </Link>
    </div>
  );
  if (newest.state === "loading")
    return (
      <section className="lk-block" aria-busy="true">
        {head}
        <div className="lk-post lk-post-skeleton" aria-hidden="true">
          <span className="lk-post-cover" />
          <span className="lk-post-body">
            <span className="lk-bar" />
            <span className="lk-bar lk-bar-wide" />
          </span>
        </div>
      </section>
    );
  const { post } = newest;
  const meta = [post.category, post.readTime].filter(Boolean).join(" · ");
  const date = day(post.publishedAt);
  return (
    <section className="lk-block">
      {head}
      <Link to={sitePath(`blog/${post.slug}`)} className="lk-post">
        {post.image && (
          <img
            className="lk-post-cover"
            src={post.image}
            {...mediaImageProps(post.image, "(max-width: 440px) 100vw, 440px")}
            alt=""
            loading="lazy"
            decoding="async"
          />
        )}
        <span className="lk-post-body">
          {meta && <span className="lk-post-meta">{meta}</span>}
          <span className="lk-post-title">{post.title}</span>
          {date && (
            <time className="lk-post-date" dateTime={post.publishedAt}>
              {date}
            </time>
          )}
        </span>
      </Link>
    </section>
  );
}

const SHOTS = PROJECTS.flatMap((p) => (p.desktop ? [p.desktop] : [])).slice(0, 3);

function SiteShot({ shot }: { shot: Shot }) {
  const src = useShotSrc(shot);
  return (
    <img src={src} alt="" width={shot.width} height={shot.height} loading="lazy" decoding="async" />
  );
}

/** The site's own project screenshots (dark ones on a dark page), linking home. */
export function WebsiteBlock({ title }: { title: string }) {
  return (
    <section className="lk-block">
      <h2 className="lk-h2">{title}</h2>
      <Link to={sitePath()} className="lk-site">
        <span className="lk-site-strip">
          {SHOTS.map((shot) => (
            <SiteShot key={shot.src} shot={shot} />
          ))}
        </span>
        <span className="lk-site-cap">
          <span className="lk-card-text">
            <span className="lk-site-title">oceaniccoder.dev</span>{" "}
            <span className="lk-card-sub">My projects, CV, and how to book a call</span>
          </span>
          <LuArrowUpRight className="lk-go" aria-hidden="true" focusable="false" />
        </span>
      </Link>
    </section>
  );
}
