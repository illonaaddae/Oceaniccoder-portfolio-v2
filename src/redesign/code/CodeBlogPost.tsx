import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LuArrowLeft, LuArrowRight, LuThumbsDown, LuThumbsUp } from "react-icons/lu";
import type { BlogPost } from "@/types";
import { mediaImageProps } from "@/utils/imageOptimizer";
import {
  BlogPostNotFoundError,
  addReaction,
  getBlogPostBySlug,
  getBlogPosts,
  getPostReactions,
  getPostViewStats,
  getVisitorReaction,
  recordBlogView,
} from "@/services/api";
import ArticleSkeleton from "./blog/ArticleSkeleton";
import { neighbours, readTimeOf } from "./blog/indexModel";
import { findSavedPost } from "./blog/savedPosts";
import ArticleComments from "./blog/ArticleComments";
import { ArticleBody } from "./blog/ArticleBody";
import CodeNotFound from "./CodeNotFound";
import { sitePath } from "../base";
import PageMeta from "../PageMeta";
import { PAGES, absoluteImage, pageTitle, plainDescription } from "../seo";

type Counts = { likes: number; dislikes: number };

/**
 * The article for this slug. "Missing" means the API answered and there is no
 * such published post. "Failed" means it couldn't be loaded at all: then a
 * saved post (the ones home shows) stands in when the slug matches one.
 */
function useArticle(slug?: string) {
  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    if (!slug) {
      setPost(null);
      setLoading(false);
      return;
    }
    getBlogPostBySlug(slug)
      .then((item) => {
        if (active && item.published !== false) setPost(item);
        else if (active) setPost(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof BlogPostNotFoundError) {
          setPost(null);
          return;
        }
        setPost(findSavedPost(slug));
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);
  return { post, loading, failed };
}

/** The post to read after this one (the next older), and the one before it. */
function useNextReads(slug?: string) {
  const [list, setList] = useState<BlogPost[]>([]);
  useEffect(() => {
    let active = true;
    getBlogPosts()
      .then((items) => {
        if (active) setList(items.filter((p) => p.published !== false));
      })
      .catch(() => {
        // The article still reads fine without its "Read next" links.
      });
    return () => {
      active = false;
    };
  }, []);
  return slug ? neighbours(list, slug) : { newer: null, older: null };
}

function ReadNext({ next, other }: { next: BlogPost; other: BlogPost | null }) {
  return (
    <nav className="bl-next" aria-label="Read next">
      <p className="bl-next-label">Read next</p>
      <article className="bl-next-card">
        {next.image && (
          <div className="bl-next-media">
            <img
              src={next.image}
              {...mediaImageProps(next.image, "(min-width: 760px) min(42vw, 400px), 100vw")}
              alt=""
              loading="lazy"
              decoding="async"
            />
          </div>
        )}
        <div className="bl-next-text">
          {next.category && <p className="bl-next-kicker">{next.category}</p>}
          <h2 className="bl-next-title">
            <Link to={sitePath(`blog/${next.slug}`)} className="bl-next-link">
              {next.title}
            </Link>
          </h2>
          {next.excerpt && (
            <p className="bl-next-excerpt">{next.excerpt.replace(/[*_`#>]+/g, "")}</p>
          )}
          <p className="bl-next-meta">
            <span>{readTimeOf(next)}</span>
            <span className="bl-next-go" aria-hidden="true">
              <LuArrowRight />
            </span>
          </p>
        </div>
      </article>
      {other && (
        <Link to={sitePath(`blog/${other.slug}`)} className="bl-next-other">
          <span className="bl-next-other-label">Newer</span>
          <span className="bl-next-other-title">{other.title}</span>
        </Link>
      )}
    </nav>
  );
}

function useReadership(postId?: string) {
  const [readers, setReaders] = useState(0);
  useEffect(() => {
    if (!postId) return;
    let active = true;
    const key = `blog_view_recorded_${postId}`;
    let counted = false;
    try {
      counted = sessionStorage.getItem(key) === "1";
    } catch {
      /* Count when storage is unavailable. */
    }
    const load = async () => {
      if (!counted) {
        try {
          sessionStorage.setItem(key, "1");
        } catch {
          /* Keep view counting functional. */
        }
        const recorded = await recordBlogView(postId);
        if (active && recorded) {
          setReaders(recorded.readers);
          return;
        }
      }
      const stats = await getPostViewStats(postId);
      if (active) setReaders(stats.readers);
    };
    void load();
    return () => {
      active = false;
    };
  }, [postId]);
  return readers;
}

function useArticleReactions(postId?: string) {
  const [counts, setCounts] = useState<Counts>({ likes: 0, dislikes: 0 });
  const [mine, setMine] = useState<"like" | "dislike" | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!postId) return;
    let active = true;
    Promise.all([getPostReactions(postId), getVisitorReaction(postId)])
      .then(([next, own]) => {
        if (active) {
          setCounts(next);
          setMine(own);
        }
      })
      .catch(() => {
        /* Counts stay at zero; the buttons still work. */
      });
    return () => {
      active = false;
    };
  }, [postId]);
  const react = async (kind: "like" | "dislike") => {
    if (!postId || busy) return;
    const beforeCounts = counts;
    const beforeMine = mine;
    const key = kind === "like" ? "likes" : "dislikes";
    const other = kind === "like" ? "dislikes" : "likes";
    setBusy(true);
    setCounts((current) => ({
      ...current,
      [key]: Math.max(0, current[key] + (mine === kind ? -1 : 1)),
      [other]: Math.max(0, current[other] - (mine && mine !== kind ? 1 : 0)),
    }));
    setMine(mine === kind ? null : kind);
    try {
      await addReaction(postId, kind);
    } catch {
      setCounts(beforeCounts);
      setMine(beforeMine);
    } finally {
      setBusy(false);
    }
  };
  return { counts, mine, busy, react };
}

export default function CodeBlogPost() {
  const { slug } = useParams();
  const { post, loading, failed } = useArticle(slug);
  // A saved stand-in has no real id: don't count views or reactions for it.
  const liveId = failed ? undefined : post?.$id;
  const readers = useReadership(liveId);
  const { counts, mine, busy, react } = useArticleReactions(liveId);
  const { newer, older } = useNextReads(post?.slug);

  if (loading) return <ArticleSkeleton />;
  if (failed && !post)
    return (
      <section className="wrap p-top bl-article">
        <PageMeta {...PAGES.blog} path={`/blog/${slug}`} />
        <Link className="bl-back" to={sitePath("blog")}>
          <LuArrowLeft aria-hidden="true" /> All writing
        </Link>
        <header className="bl-article-head">
          <h1>This article couldn’t be loaded.</h1>
        </header>
        <div className="bl-prose">
          <p className="bl-state" role="status">
            Please try again later.
          </p>
        </div>
      </section>
    );
  if (!post) return <CodeNotFound message="That post isn’t here." />;

  const date =
    post.publishedAt && !Number.isNaN(new Date(post.publishedAt).valueOf())
      ? new Date(post.publishedAt)
      : null;
  const dateText =
    date?.toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" }) ??
    "Date unavailable";
  return (
    <section className="wrap p-top bl-article">
      <PageMeta
        title={pageTitle(post.title)}
        description={plainDescription(post.excerpt || post.title)}
        path={`/blog/${post.slug || slug}`}
        image={absoluteImage(post.image)}
        type="article"
      />
      <Link className="bl-back" to={sitePath("blog")}>
        <LuArrowLeft aria-hidden="true" /> All writing
      </Link>
      <article>
        <header className="bl-article-head">
          {post.category && <p className="bl-kicker">{post.category}</p>}
          <h1>{post.title}</h1>
          <div className="bl-byline">
            <time dateTime={date?.toISOString()}>{dateText}</time>
            {post.readTime && <span>{post.readTime}</span>}
            {readers > 0 && (
              <span>
                {readers} {readers === 1 ? "reader" : "readers"}
              </span>
            )}
          </div>
        </header>
        {post.image && (
          <figure className="bl-cover">
            <img
              src={post.image}
              {...mediaImageProps(post.image, "min(100vw, 900px)")}
              alt=""
              fetchPriority="high"
              decoding="async"
            />
          </figure>
        )}
        {failed ? (
          <div className="bl-prose">
            {post.excerpt && <p>{post.excerpt}</p>}
            <p className="bl-state" role="status">
              The full article couldn’t be loaded. Please try again later.
            </p>
          </div>
        ) : (
          <ArticleBody content={post.content || ""} />
        )}
      </article>
      {!failed && (
        <section className="bl-reactions" aria-labelledby="bl-reaction-title">
          <div>
            <h2 id="bl-reaction-title">Was this useful?</h2>
            <p>Your feedback helps shape future writing.</p>
          </div>
          <div className="bl-reaction-actions">
            <button
              type="button"
              aria-pressed={mine === "like"}
              disabled={busy}
              onClick={() => void react("like")}
            >
              <LuThumbsUp aria-hidden="true" /> Helpful <span>{counts.likes}</span>
            </button>
            <button
              type="button"
              aria-pressed={mine === "dislike"}
              disabled={busy}
              onClick={() => void react("dislike")}
            >
              <LuThumbsDown aria-hidden="true" /> Not yet <span>{counts.dislikes}</span>
            </button>
          </div>
        </section>
      )}
      {!failed && <ArticleComments postId={post.$id} />}
      {(older || newer) && (
        <ReadNext next={(older ?? newer) as BlogPost} other={older ? newer : null} />
      )}
      <Link className="bl-back bl-bottom-back" to={sitePath("blog")}>
        <LuArrowLeft aria-hidden="true" /> More writing
      </Link>
    </section>
  );
}
