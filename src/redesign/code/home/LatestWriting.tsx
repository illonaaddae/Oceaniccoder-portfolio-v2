import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { COLLECTIONS } from "@/services/api/collections";
import { listRows } from "@/services/api/dataApi";
import type { BlogPost } from "@/types";
import { SAVED_POSTS, type SavedPost } from "../blog/savedPosts";
import { useNear } from "./useNear";
import { sitePath } from "../../base";

const SHOW = 3;

type Post = SavedPost;

/* Excerpts are Markdown in the dashboard; show them as plain text. */
const plainText = (value: string) =>
  value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

const day = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.valueOf())
    ? ""
    : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(
        d,
      );
};

function useNewestPosts(enabled: boolean) {
  const [posts, setPosts] = useState<Post[]>(SAVED_POSTS);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    // A few extra rows, so unpublished drafts can be skipped and still leave three.
    listRows<BlogPost>(COLLECTIONS.BLOG_POSTS, {
      orderBy: "publishedAt",
      dir: "desc",
      limit: SHOW + 3,
    })
      .then((r) => {
        if (!alive) return;
        const rows = r.documents
          .filter((p) => p.published !== false && p.title && p.slug)
          .slice(0, SHOW);
        if (rows.length) setPosts(rows);
      })
      .catch(() => {
        /* keep the saved posts */
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return { posts, loading };
}

/**
 * Latest writing: the three newest posts, read live from the dashboard (the
 * saved posts in blog/savedPosts.ts show until the rows arrive). Heading on the left, posts as
 * plain rows on the right, matching the Writing page. Nothing loads until the
 * section is near the screen.
 */
export default function LatestWriting() {
  const { ref, near } = useNear<HTMLElement>("400px");
  const { posts, loading } = useNewestPosts(near);

  return (
    <section className="hs-live" aria-labelledby="hs-live-title" ref={ref}>
      <div className="wrap hs-writing">
        <div className="hs-writing-head">
          <h2 id="hs-live-title">Latest writing.</h2>
          <p className="muted">What I&rsquo;ve been thinking about lately.</p>
          <Link to={sitePath("blog")} className="hs-writing-all">
            <span className="hs-writing-all-text">All writing</span>
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        <ol className="hs-writing-list" aria-busy={loading}>
          {posts.map((post) => (
            <li key={post.slug} className="hs-post">
              <div className="hs-post-text">
                <p className="hs-writing-meta">
                  <time dateTime={post.publishedAt}>{day(post.publishedAt)}</time>
                  {post.readTime && <span>{post.readTime}</span>}
                  {post.category && <span>{post.category}</span>}
                </p>
                {/* The link stretches over the whole row, so the row is the target. */}
                <Link to={sitePath(`blog/${post.slug}`)} className="hs-writing-title">
                  {post.title}
                </Link>
                {post.excerpt && <p className="hs-post-excerpt">{plainText(post.excerpt)}</p>}
              </div>
              <span className="hs-post-go" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20">
                  <path
                    d="M5 12h14M13 6l6 6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
