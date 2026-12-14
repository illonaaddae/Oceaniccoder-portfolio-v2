import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LuChevronRight,
  LuEyeOff,
  LuLock,
  LuMessageSquare,
  LuMessagesSquare,
  LuNewspaper,
  LuReply,
} from "react-icons/lu";
import type { BlogPost, Comment } from "@/types";
import { deleteComment, getAllComments, getBlogPosts, updateComment } from "@/services/api";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { useConfirmOrNative } from "../../ConfirmContext";
import { useDash } from "../../shell/DashContext";
import {
  Alert,
  Kpi,
  KpiRow,
  Pills,
  RefreshButton,
  SearchBox,
  initials,
  shortDate,
  snippet,
  useDebounced,
  useListSort,
  type SortCol,
} from "../shared/listKit";
import { CommentDrawer } from "./CommentDrawer";
import {
  FILTERS,
  FILTER_LABELS,
  compareComments,
  inFilter,
  isHidden,
  matchesSearch,
  type CommentFilter,
  type SortKey,
} from "./commentView";
import "../Messages/messages.css";
import "./comments.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "who", label: "Comment", asc: "A to Z", desc: "Z to A" },
  { key: "status", label: "Status", asc: "hidden first", desc: "on the site first" },
  { key: "date", label: "Posted", asc: "oldest first", desc: "newest first" },
];

interface CommentsTabProps {
  theme: "light" | "dark";
  isReadOnly?: boolean;
}

/** Blog comments: who said what on which post, hidden or shown, newest first. */
export const CommentsTab: React.FC<CommentsTabProps> = ({ theme, isReadOnly = false }) => {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const [comments, setComments] = useState<Comment[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<CommentFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [c, p] = await Promise.all([getAllComments(), getBlogPosts()]);
      setComments(c);
      setPosts(p);
    } catch {
      setLoadError("Couldn't load comments. Check your connection and refresh.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const postsById = useMemo(() => new Map(posts.map((p) => [p.$id, p])), [posts]);
  const byId = useMemo(() => new Map(comments.map((c) => [c.$id, c])), [comments]);
  const postTitle = useCallback(
    (postId: string) => postsById.get(postId)?.title || "A deleted post",
    [postsById],
  );

  // The public dashboard never searches what people wrote.
  const searched = useMemo(
    () =>
      isReadOnly ? comments : comments.filter((c) => matchesSearch(c, search, postTitle(c.postId))),
    [comments, search, isReadOnly, postTitle],
  );
  const filtered = useMemo(() => searched.filter((c) => inFilter(c, filter)), [searched, filter]);

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareComments,
    initial: { key: "date", dir: "desc" },
    startsAsc: ["who", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: CommentFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const hidden = comments.filter(isHidden).length;
  const replies = comments.filter((c) => c.parentId).length;
  const onPosts = new Set(comments.map((c) => c.postId)).size;
  const count = (f: CommentFilter) => searched.filter((c) => inFilter(c, f)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && comments.length === 0;
  const open = openId ? (byId.get(openId) ?? null) : null;

  const toggle = async (c: Comment) => {
    if (busy) return;
    const hide = !isHidden(c);
    setBusy(true);
    try {
      await updateComment(c.$id, { isApproved: !hide });
      setComments((list) => list.map((x) => (x.$id === c.$id ? { ...x, isApproved: !hide } : x)));
      toast.success(
        hide ? `Hid ${c.authorName}'s comment.` : `${c.authorName}'s comment is back on the site.`,
      );
    } catch {
      toast.error("Couldn't change the comment. Nothing changed; try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Comment) => {
    if (busy) return;
    const ok = await confirm({
      message: `Delete ${c.authorName}'s comment?`,
      description: "This permanently removes it from the post. Hiding it can be undone instead.",
      confirmLabel: "Delete comment",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteComment(c.$id);
      setComments((list) => list.filter((x) => x.$id !== c.$id));
      setOpenId(null);
      toast.success(`Deleted ${c.authorName}'s comment.`);
    } catch {
      toast.error("Couldn't delete the comment. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const lede = firstLoad
    ? "Loading comments…"
    : comments.length === 0
      ? "From readers of your blog"
      : hidden
        ? `${comments.length - hidden} on the site, ${hidden} hidden`
        : `${comments.length} on the site`;

  const statusChip = (c: Comment) => (
    <span className="cw-status" data-tone={isHidden(c) ? "warn" : "ok"}>
      <span className="sr-only">, status </span>
      {isHidden(c) ? "Hidden" : "On the site"}
    </span>
  );
  const posted = (c: Comment) => (
    <span className="cw-date">
      <span className="sr-only">, posted </span>
      {shortDate(c.$createdAt)}
    </span>
  );

  const rowBody = (c: Comment) =>
    isReadOnly ? (
      <>
        <span className="cw-who">
          <span className="cw-avatar" aria-hidden="true">
            <LuLock />
          </span>
          <span className="cw-who-text">
            <span className="cw-name">Private comment</span>
          </span>
        </span>
        {statusChip(c)}
        {posted(c)}
      </>
    ) : (
      <>
        <span className="cw-who">
          <span className="cw-avatar" aria-hidden="true">
            {initials(c.authorName)}
          </span>
          <span className="cw-who-text">
            <span className="cw-name">
              {c.authorName}
              {c.parentId && (
                <span className="cm-reply-tag">
                  <LuReply aria-hidden="true" />
                  <span className="sr-only">, </span>reply
                </span>
              )}
            </span>
            <span className="cw-meta cm-post">
              <span className="sr-only">, on </span>
              {postTitle(c.postId)}
            </span>
            <span className="cw-meta cm-snippet">
              <span className="sr-only">, </span>
              {snippet(c.content)}
            </span>
          </span>
        </span>
        {statusChip(c)}
        {posted(c)}
      </>
    );

  const openPost = open ? postsById.get(open.postId) : undefined;

  return (
    <div className="cw lp cm">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Comments</h1>
          <p className="cw-lede">{lede}</p>
        </div>
        {!isReadOnly && (
          <div className="cw-head-actions">
            <RefreshButton loading={loading} onRefresh={() => void load()} />
          </div>
        )}
      </header>

      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {isReadOnly && (
        <p className="ms-private">
          <LuLock aria-hidden="true" />
          What readers write stays private. Only the admin sees comments here.
        </p>
      )}
      {loadError && <Alert onDismiss={() => setLoadError("")}>{loadError}</Alert>}

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuMessagesSquare} label="Comments">
          {comments.length}
        </Kpi>
        <Kpi icon={LuEyeOff} label="Hidden">
          {hidden}
        </Kpi>
        <Kpi icon={LuReply} label="Replies">
          {replies}
        </Kpi>
        <Kpi icon={LuNewspaper} label="Posts with comments">
          {onPosts}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show comments"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        {!isReadOnly && (
          <SearchBox
            label="Search comments"
            value={search}
            onChange={changeSearch}
            placeholder="Name, email, post or words in the comment"
          />
        )}
        {sorting.bar}
      </div>

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuMessageSquare />
          </span>
          <p className="cw-empty-title">
            {comments.length === 0
              ? "No comments yet"
              : search
                ? "No comments match your search"
                : filter === "hidden"
                  ? "Nothing hidden"
                  : filter === "replies"
                    ? "No replies yet"
                    : "No comments on the site"}
          </p>
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols cm-cols" role="group" aria-label="Sort comments">
              {sorting.head("who")}
              {sorting.head("status")}
              {sorting.head("date")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Comments">
              {pageItems.map((c) => (
                <li key={c.$id}>
                  {isReadOnly ? (
                    <div className="cw-row lp-row cm-row">{rowBody(c)}</div>
                  ) : (
                    <button
                      type="button"
                      className="cw-row lp-row cm-row"
                      data-hidden={isHidden(c) || undefined}
                      aria-haspopup="dialog"
                      onClick={() => setOpenId(c.$id)}
                    >
                      {rowBody(c)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}

      {!isReadOnly && (
        <CommentDrawer
          comment={open}
          parent={open?.parentId ? (byId.get(open.parentId) ?? null) : null}
          postTitle={open ? postTitle(open.postId) : ""}
          postSlug={openPost?.slug || null}
          theme={theme}
          busy={busy}
          onClose={() => setOpenId(null)}
          onToggle={(c) => void toggle(c)}
          onDelete={(c) => void remove(c)}
        />
      )}
    </div>
  );
};

export default CommentsTab;
