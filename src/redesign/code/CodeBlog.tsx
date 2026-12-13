import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import PageMeta from "../PageMeta";
import { PAGES } from "../seo";
import { Link, useSearchParams } from "react-router-dom";
import { LuArrowRight, LuSearch, LuX } from "react-icons/lu";
import type { BlogPost } from "@/types";
import { getBlogPosts } from "@/services/api";
import { mediaImageProps } from "@/utils/imageOptimizer";
import { PAGE_SIZE, filterPosts, groupByYear, readTimeOf, topicsOf } from "./blog/indexModel";
import { savedPostRows } from "./blog/savedPosts";
import { sitePath } from "../base";
import { Pager, revealPage } from "./Pager";
import "./pager.css";

const dateLabel = (value?: string, month: "short" | "long" = "short") => {
  if (!value) return "Undated";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Undated"
    : date.toLocaleDateString("en", { year: "numeric", month, day: "numeric" });
};

/* Excerpts are written in Markdown in the dashboard; the list shows them as
   plain text, so strip the marks instead of printing asterisks. */
const plainText = (value: string) =>
  value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/* When the posts can't be loaded, show the saved posts home shows, so the
   two pages agree, and say the list is incomplete. */
function usePosts() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    getBlogPosts()
      .then((items) => {
        if (active) setPosts(items.filter((post) => post.published !== false));
      })
      .catch(() => {
        if (!active) return;
        setPosts(savedPostRows());
        setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return { posts, loading, error };
}

/** The page number in ?page=, counted from 1; anything else is page 1. */
const pageFromUrl = (value: string | null) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 1 ? n : 1;
};

/**
 * Writing index. The newest post leads with its cover, then topics and a
 * search narrow the archive, which is grouped by year and shown ten rows a
 * page, so a hundred posts never become one long scroll. The page is in the
 * address (?page=2; page 1 has none), so Back and shared links keep it.
 */
export default function CodeBlog() {
  const id = useId();
  const { posts, loading, error } = usePosts();
  const [params, setParams] = useSearchParams();
  const topic = params.get("topic");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const deferredQuery = useDeferredValue(query);
  const box = useRef<HTMLDivElement>(null);
  // Set by a Previous/Next click: then focus and scroll follow the new page.
  const moved = useRef(false);
  const [paged, setPaged] = useState(false);

  const topics = useMemo(() => topicsOf(posts), [posts]);
  const q = deferredQuery.trim();
  const filtering = Boolean(topic || q);
  const results = useMemo(() => filterPosts(posts, topic, q), [posts, topic, q]);

  // The lead story is the newest post, shown only on the unfiltered first page.
  const leadPost = !filtering ? results[0] : undefined;
  const archive = leadPost ? results.slice(1) : results;
  const pages = Math.max(1, Math.ceil(archive.length / PAGE_SIZE));
  // A page past the end shows the last one.
  const current = Math.min(pageFromUrl(params.get("page")), pages) - 1;
  const lead = current === 0 ? leadPost : undefined;
  const groups = groupByYear(archive.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE));

  // Keep the URL in step so a filtered view can be shared or reloaded. A new
  // search starts again from the first page.
  useEffect(() => {
    const next = new URLSearchParams(params);
    if (q) next.set("q", q);
    else next.delete("q");
    if ((params.get("q") ?? "") !== q) next.delete("page");
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [q, params, setParams]);

  // A page number past the end (or not a number) is rewritten to the page shown.
  const asked = params.get("page");
  useEffect(() => {
    if (loading || asked === null) return;
    const want = current === 0 ? null : String(current + 1);
    if (asked === want) return;
    const next = new URLSearchParams(params);
    if (want) next.set("page", want);
    else next.delete("page");
    setParams(next, { replace: true });
  }, [loading, asked, current, params, setParams]);

  // After Previous or Next, focus the page's first row and bring the list into view.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (box.current) revealPage(box.current, ".bl-row-link");
  }, [current]);

  function pickTopic(name: string | null) {
    const next = new URLSearchParams(params);
    if (name) next.set("topic", name);
    else next.delete("topic");
    next.delete("page");
    setParams(next, { replace: true });
  }

  // A page change is a new history entry, so Back returns to the page before.
  function go(to: number) {
    if (to < 0 || to >= pages || to === current) return;
    const next = new URLSearchParams(params);
    if (to === 0) next.delete("page");
    else next.set("page", String(to + 1));
    moved.current = true;
    setPaged(true);
    setParams(next);
  }

  const count = (n: number) => `${n} ${n === 1 ? "post" : "posts"}`;
  const summary = !filtering
    ? error
      ? `The full list couldn’t be loaded. Showing the ${posts.length} newest posts.`
      : count(posts.length)
    : results.length === 0
      ? "No posts match."
      : `${count(results.length)}${topic ? ` in ${topic}` : ""}${q ? ` matching “${q}”` : ""}.`;

  return (
    <section className="wrap p-top bl-index">
      <PageMeta {...PAGES.blog} />
      <header className="bl-intro">
        <p className="bl-kicker">Notes from building software</p>
        <h1 className="p-title">Writing</h1>
        <p className="bl-deck">
          Engineering decisions, useful details, and lessons from work in progress.
        </p>
      </header>

      {loading ? (
        <div
          className="bl-skeleton"
          role="status"
          aria-live="polite"
          aria-label="Loading articles"
          aria-busy="true"
        >
          <div className="bl-lead-skeleton">
            <span />
            <span />
          </div>
          {[0, 1, 2].map((n) => (
            <div className="bl-skeleton-row" key={n}>
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <p className="bl-state">There are no published articles yet.</p>
      ) : (
        <>
          <div className="bl-tools">
            <div className="bl-search">
              <label htmlFor={`${id}-q`} className="sr-only">
                Search writing
              </label>
              <LuSearch className="bl-search-icon" aria-hidden="true" />
              <input
                id={`${id}-q`}
                type="search"
                className="bl-search-input"
                placeholder="Search writing"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="bl-search-clear"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <LuX aria-hidden="true" />
                </button>
              )}
            </div>
            {topics.length > 1 && (
              <div className="bl-topics" role="group" aria-label="Topics">
                <button type="button" aria-pressed={!topic} onClick={() => pickTopic(null)}>
                  All <span className="bl-topic-count">{posts.length}</span>
                </button>
                {topics.map((t) => (
                  <button
                    type="button"
                    key={t.name}
                    aria-pressed={topic === t.name}
                    onClick={() => pickTopic(topic === t.name ? null : t.name)}
                  >
                    {t.name} <span className="bl-topic-count">{t.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {lead && <LeadStory post={lead} />}

          <div className="bl-summary">
            <p role="status" aria-live="polite">
              {summary}
            </p>
            {filtering && (
              <button
                type="button"
                className="bl-text-btn"
                onClick={() => {
                  setQuery("");
                  pickTopic(null);
                }}
              >
                Show all
              </button>
            )}
          </div>

          <div ref={box} key={current}>
            {groups.map((g) => (
              <section key={g.year} className="bl-year" aria-labelledby={`${id}-y${g.year}`}>
                <h2 id={`${id}-y${g.year}`} className="bl-year-title">
                  {g.year}
                </h2>
                <ol className="bl-list" data-paged={paged || undefined}>
                  {g.posts.map((post, n) => (
                    <li className="bl-row" key={post.$id} style={{ "--n": n } as CSSProperties}>
                      <time className="bl-date" dateTime={post.publishedAt || undefined}>
                        {dateLabel(post.publishedAt)}
                      </time>
                      <Link className="bl-row-link" to={sitePath(`blog/${post.slug}`)}>
                        <span className="bl-row-title">{post.title}</span>
                        {post.excerpt && (
                          <span className="bl-excerpt">{plainText(post.excerpt)}</span>
                        )}
                        <span className="bl-row-meta">
                          {[post.category, readTimeOf(post)].filter(Boolean).join(" · ")}
                        </span>
                      </Link>
                      {post.image ? (
                        <img
                          className="bl-thumb"
                          src={post.image}
                          {...mediaImageProps(post.image, "(max-width: 640px) 88px, 148px")}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className="bl-thumb" aria-hidden="true" />
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          <Pager label="Writing pages" current={current} pages={pages} go={go} />
        </>
      )}
    </section>
  );
}

function LeadStory({ post }: { post: BlogPost }) {
  const meta = [dateLabel(post.publishedAt, "long"), readTimeOf(post)].filter(Boolean);
  return (
    <article className="bl-lead">
      {post.image && (
        <div className="bl-lead-media">
          <img
            src={post.image}
            {...mediaImageProps(post.image, "(min-width: 900px) min(48vw, 640px), 100vw")}
            alt=""
            fetchPriority="high"
            decoding="async"
          />
        </div>
      )}
      <div className="bl-lead-text">
        <p className="bl-lead-kicker">
          <span>Latest</span>
          {post.category && <span>{post.category}</span>}
        </p>
        <h2 className="bl-lead-title">
          <Link to={sitePath(`blog/${post.slug}`)} className="bl-lead-link">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && <p className="bl-lead-excerpt">{plainText(post.excerpt)}</p>}
        <p className="bl-lead-meta">
          <span>{meta.join(" · ")}</span>
          <span className="bl-lead-go" aria-hidden="true">
            Read it <LuArrowRight />
          </span>
        </p>
      </div>
    </article>
  );
}
