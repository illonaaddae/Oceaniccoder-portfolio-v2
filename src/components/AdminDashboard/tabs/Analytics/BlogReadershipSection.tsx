import React, { useEffect, useMemo, useState } from "react";
import { LuBookOpen } from "react-icons/lu";
import { fetchAllBlogViewStats } from "@/services/api/blogViews";
import { getBlogPosts } from "@/services/api/blog";
import { formatCount, pluralize } from "@/utils/formatCount";
import type { BlogPost, BlogViewStats } from "@/types";

interface Props {
  theme: "light" | "dark";
}

interface RankedPost {
  id: string;
  title: string;
  readers: number;
  reads: number;
}

const TOP_POSTS = 5;

/**
 * Blog readership: totals across every post plus the ranking that answers
 * "which posts are actually being read". Readers is the primary number
 * everywhere — reads only says how often the same people came back.
 */
// `theme` is kept for callers; the redesign styles follow the page theme.
export const BlogReadershipSection: React.FC<Props> = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [stats, setStats] = useState<Record<string, BlogViewStats>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getBlogPosts(), fetchAllBlogViewStats()])
      .then(([allPosts, viewStats]) => {
        if (!active) return;
        setPosts(allPosts);
        setStats(viewStats);
      })
      // A failed load says so, instead of passing for a blog nobody reads.
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const { totalReaders, totalReads, avgReaders, ranked } = useMemo(() => {
    const rows: RankedPost[] = posts.map((post) => ({
      id: post.$id,
      title: post.title,
      readers: stats[post.$id]?.readers ?? 0,
      reads: stats[post.$id]?.reads ?? 0,
    }));

    const readers = rows.reduce((sum, r) => sum + r.readers, 0);
    const reads = rows.reduce((sum, r) => sum + r.reads, 0);

    return {
      totalReaders: readers,
      totalReads: reads,
      avgReaders: rows.length > 0 ? Math.round(readers / rows.length) : 0,
      ranked: [...rows].sort((a, b) => b.readers - a.readers || b.reads - a.reads),
    };
  }, [posts, stats]);

  const top = ranked.slice(0, TOP_POSTS);
  const busiest = top[0]?.readers ?? 0;
  return (
    <div className="glass-card mr-card">
      <div className="mr-card-head">
        <span className="ql-icon" aria-hidden="true">
          <LuBookOpen />
        </span>
        <div>
          <h3 className="mr-card-title">Blog readership</h3>
          <p className="cw-meta">
            Unique readers per post, and how often they come back. A refresh by the same person
            counts as a read, not a new reader.
          </p>
        </div>
      </div>

      {loading ? (
        <>
          <p className="sr-only">Loading readership…</p>
          <div className="mr-read-skel" aria-hidden="true">
            <span className="ov-skel" />
            <span className="ov-skel" />
            <span className="ov-skel" />
          </div>
        </>
      ) : failed ? (
        <p className="cw-meta">Readership couldn&apos;t load. Refresh to try again.</p>
      ) : (
        <>
          <dl className="mr-stats">
            {[
              { label: "Unique readers", value: totalReaders },
              { label: "Total reads", value: totalReads },
              { label: "Avg readers / post", value: avgReaders },
            ].map((stat) => (
              <div key={stat.label} className="mr-stat">
                <dt className="cw-meta">{stat.label}</dt>
                <dd className="mr-stat-value">{formatCount(stat.value)}</dd>
              </div>
            ))}
          </dl>

          <h4 className="mr-sub-title">Most read posts</h4>
          {top.length === 0 || busiest === 0 ? (
            <p className="cw-meta">
              No reads recorded yet. Counts start the moment someone opens a post.
            </p>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
            <ol role="list" className="mr-reads">
              {top.map((post, index) => (
                <li key={post.id}>
                  <div className="mr-read-line">
                    <span className="mr-read-title">
                      <span className="mr-read-n">{index + 1}.</span>
                      {post.title}
                    </span>
                    <span className="cw-meta mr-read-count">
                      {formatCount(post.readers)} {pluralize(post.readers, "reader")}
                      {post.reads > post.readers && ` · ${formatCount(post.reads)} reads`}
                    </span>
                  </div>
                  <div className="mr-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(4, (post.readers / busiest) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
};

export default BlogReadershipSection;
