import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import {
  LuBookOpen,
  LuChevronRight,
  LuFilePen,
  LuNewspaper,
  LuPlus,
  LuStar,
  LuUsers,
} from "react-icons/lu";
import type { BlogPost } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { IMAGES } from "@/utils/imageUrls";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { BlogTabProps } from "./Blog/types";
import { useBlogForm } from "./Blog/useBlogForm";
import { useBlogViewStats } from "./Blog/useBlogViewStats";
import { BlogFormFields } from "./Blog/BlogFormFields";
import { BlogContentEditor } from "./Blog/BlogContentEditor";
import { BlogTagsInput } from "./Blog/BlogTagsInput";
import { BlogFormSettings } from "./Blog/BlogFormSettings";
import { BlogFormActions } from "./Blog/BlogFormActions";
import {
  FILTERS,
  FILTER_LABELS,
  comparePosts,
  inFilter,
  isPublished,
  matchesSearch,
  totalReaders,
  type PostFilter,
  type SortKey,
} from "./Blog/blogView";
import {
  Kpi,
  KpiRow,
  Pills,
  SearchBox,
  shortDate,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Blog/blog.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "title", label: "Post", asc: "A to Z", desc: "Z to A" },
  { key: "category", label: "Category", asc: "A to Z", desc: "Z to A" },
  { key: "readers", label: "Readers", num: true, asc: "fewest first", desc: "most first" },
  { key: "status", label: "Status", asc: "published first", desc: "drafts first" },
  { key: "date", label: "Date", asc: "oldest first", desc: "newest first" },
];

type Part = "details" | "content" | "publish";
const PARTS: { key: Part; label: string }[] = [
  { key: "details", label: "Details" },
  { key: "content", label: "Content" },
  { key: "publish", label: "Publishing" },
];

const FALLBACK_IMAGE = IMAGES.blogPlaceholder1;

/** The cover, or a quiet icon when a post has none. Decorative: the title is beside it. */
function Thumb({ post }: { post: BlogPost }) {
  if (!post.image) {
    return (
      <span className="ql-icon blt-thumb" aria-hidden="true">
        <LuNewspaper />
      </span>
    );
  }
  return (
    <img
      className="blt-thumb"
      src={post.image}
      alt=""
      loading="lazy"
      decoding="async"
      onError={(e) => {
        (e.target as HTMLImageElement).src = FALLBACK_IMAGE;
      }}
    />
  );
}

const BlogTab: React.FC<BlogTabProps> = ({
  blogPosts,
  onAdd,
  onEdit,
  onDelete,
  loading,
  theme = "dark",
  isReadOnly = false,
}) => {
  const blog = useBlogForm(blogPosts, onAdd, onEdit, onDelete);
  const views = useBlogViewStats();
  const confirm = useConfirmOrNative();
  const formId = `${useId()}-post`;
  const [filter, setFilter] = useState<PostFilter>("all");
  const [search, setSearch] = useState("");
  const [editorMode, setEditorMode] = useState<"write" | "preview">("write");
  const [contentError, setContentError] = useState<string | null>(null);
  const [part, setPart] = useState<Part>("details");

  const searched = useMemo(
    () => blogPosts.filter((p) => matchesSearch(p, search)),
    [blogPosts, search],
  );
  const filtered = useMemo(() => searched.filter((p) => inFilter(p, filter)), [searched, filter]);

  const compare = useCallback(
    (a: BlogPost, b: BlogPost, key: SortKey) => comparePosts(a, b, key, views.stats),
    [views.stats],
  );
  // Pagination is read below; the sort hook resets it through this ref.
  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare,
    initial: { key: "date", dir: "desc" },
    startsAsc: ["title", "category", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: PostFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const published = blogPosts.filter(isPublished).length;
  const drafts = blogPosts.length - published;
  const featured = blogPosts.filter((p) => p.featured).length;
  const count = (f: PostFilter) => searched.filter((p) => inFilter(p, f)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = !!loading && blogPosts.length === 0;

  const readersOf = (p: BlogPost) => views.stats[p.$id]?.readers ?? 0;

  const editing = blog.editingPost;
  const openNew = () => {
    setPart("details");
    setEditorMode("write");
    setContentError(null);
    blog.openNewPostModal();
  };
  const openEdit = (p: BlogPost) => {
    setPart("details");
    setEditorMode("write");
    setContentError(null);
    blog.openEditModal(p);
  };
  // The content field can be out of sight in Preview, where the browser can't
  // point at it, so an empty body is caught here and shown in Write.
  const submit = (e: React.FormEvent) => {
    if (blog.submitting) {
      e.preventDefault();
      return;
    }
    if (!blog.formData.content?.trim()) {
      e.preventDefault();
      setPart("content");
      setEditorMode("write");
      setContentError("Write the post before saving it.");
      requestAnimationFrame(() => blog.contentTextareaRef.current?.focus());
      return;
    }
    setContentError(null);
    blog.handleSubmit(e);
  };
  // A required field on a hidden part: show that part so the browser can point at it.
  const onInvalid = (e: React.FormEvent<HTMLFormElement>) => {
    const want = (e.target as HTMLElement).closest<HTMLElement>("[data-part]")?.dataset.part;
    if (want && want !== part) setPart(want as Part);
  };
  const closeDrawer = async () => {
    if (blog.isDirty() && !(await confirm(DISCARD))) return;
    blog.closeModal();
  };
  const deletePost = async () => {
    if (!editing) return;
    if (await blog.handleDelete(editing.$id)) blog.closeModal();
  };

  const rowBody = (p: BlogPost) => (
    <>
      <span className="cw-who">
        <Thumb post={p} />
        <span className="cw-who-text">
          <span className="cw-name bl-title">
            {p.title}
            {p.featured && (
              <span className="bl-star">
                <LuStar aria-hidden="true" />
                <span className="sr-only">, featured</span>
              </span>
            )}
          </span>
          <span className="cw-meta">
            {/* Phones have no Category, Readers or Date columns: they lead this line. */}
            <span className="lp-phone">
              <span className="sr-only">, </span>
              {[
                shortDate(p.publishedAt),
                views.status === "ready" &&
                  `${readersOf(p)} ${readersOf(p) === 1 ? "reader" : "readers"}`,
                p.category,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="blt-excerpt">
              <span className="sr-only">, </span>
              {p.excerpt}
            </span>
          </span>
        </span>
      </span>
      <span className="cw-cell">
        <span className="sr-only">, category </span>
        {p.category || "—"}
      </span>
      <span className="lp-amt bl-readers">
        <span className="sr-only">, readers </span>
        {views.status === "ready" ? readersOf(p) : "—"}
      </span>
      <span className="cw-status" data-tone={isPublished(p) ? "ok" : "warn"}>
        <span className="sr-only">, status </span>
        {isPublished(p) ? "Published" : "Draft"}
      </span>
      <span className="cw-cell cw-date lp-date">
        <span className="sr-only">, </span>
        {shortDate(p.publishedAt) || "—"}
      </span>
    </>
  );

  return (
    <div className="cw lp bl">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Blog</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading posts…"
              : `${published} published${drafts ? `, ${drafts} ${drafts === 1 ? "draft" : "drafts"}` : ""}`}
          </p>
        </div>
        {!isReadOnly && (
          <div className="cw-head-actions">
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-haspopup="dialog"
              onClick={openNew}
            >
              <LuPlus aria-hidden="true" /> New post
            </button>
          </div>
        )}
      </header>

      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuBookOpen} label="Published">
          {published}
        </Kpi>
        <Kpi icon={LuFilePen} label="Drafts" tone={drafts ? "warn" : undefined}>
          {drafts}
        </Kpi>
        <Kpi icon={LuStar} label="Featured">
          {featured}
        </Kpi>
        <Kpi
          icon={LuUsers}
          label="Readers"
          sub={views.status === "error" ? "Couldn't load readers" : "Unique, across every post"}
        >
          {views.status === "ready" ? totalReaders(views.stats) : "—"}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show posts"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search posts"
          value={search}
          onChange={changeSearch}
          placeholder="Title, excerpt, category or tag"
        />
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
            <LuNewspaper />
          </span>
          <p className="cw-empty-title">
            {blogPosts.length === 0
              ? "No posts yet"
              : search
                ? "No posts match your search"
                : `No ${FILTER_LABELS[filter].toLowerCase()} posts`}
          </p>
          {blogPosts.length === 0 && !isReadOnly && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={openNew}
            >
              <LuPlus aria-hidden="true" /> Write your first post
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols bl-cols" role="group" aria-label="Sort posts">
              {sorting.head("title")}
              {sorting.head("category")}
              {sorting.head("readers")}
              {sorting.head("status")}
              {sorting.head("date")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Posts">
              {pageItems.map((p) => (
                <li key={p.$id}>
                  {isReadOnly ? (
                    // The public dashboard only reads: a row opens the post on the site.
                    p.slug ? (
                      <a
                        className="cw-row lp-row blt-row"
                        href={`/blog/${p.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {rowBody(p)}
                        <LuChevronRight className="cw-go" aria-hidden="true" />
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <div className="cw-row lp-row blt-row">{rowBody(p)}</div>
                    )
                  ) : (
                    <button
                      type="button"
                      className="cw-row lp-row blt-row"
                      aria-haspopup="dialog"
                      onClick={() => openEdit(p)}
                    >
                      {rowBody(p)}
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
        <DetailDrawer
          open={blog.showModal}
          onClose={() => void closeDrawer()}
          theme={theme}
          size="wide"
          lead={
            <span className="ov-chip" aria-hidden="true">
              <LuNewspaper />
            </span>
          }
          title={editing ? "Edit post" : "New post"}
          subtitle={editing ? editing.title : "Write it, then save it as published or a draft"}
          bar={
            <div className="dash-pills lp-dform-nav" role="group" aria-label="Part of the form">
              {PARTS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className="dash-pill"
                  aria-pressed={part === s.key}
                  aria-controls={`${formId}-${s.key}`}
                  onClick={() => setPart(s.key)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          }
          footer={
            <BlogFormActions
              theme={theme}
              formId={formId}
              submitting={blog.submitting}
              isEditing={!!editing}
              onSendTest={blog.sendTestNewsletter}
              viewHref={editing?.slug && isPublished(editing) ? `/blog/${editing.slug}` : undefined}
              onDelete={editing ? () => void deletePost() : undefined}
            />
          }
        >
          <form
            id={formId}
            onSubmit={submit}
            onInvalidCapture={onInvalid}
            className="bl-form"
            aria-label={editing ? "Edit post" : "New post"}
          >
            <section
              id={`${formId}-details`}
              data-part="details"
              className="bl-part"
              hidden={part !== "details"}
              aria-label="Details"
            >
              <BlogFormSettings
                formData={blog.formData}
                setFormData={blog.setFormData}
                theme={theme}
                part="cover"
              />
              <BlogFormFields
                formData={blog.formData}
                setFormData={blog.setFormData}
                theme={theme}
              />
              <BlogTagsInput
                tags={blog.formData.tags || []}
                tagInput={blog.tagInput}
                setTagInput={blog.setTagInput}
                onAddTag={blog.handleAddTag}
                onRemoveTag={blog.handleRemoveTag}
                theme={theme}
              />
            </section>
            <section
              id={`${formId}-content`}
              data-part="content"
              className="bl-part"
              hidden={part !== "content"}
              aria-label="Content"
            >
              <BlogContentEditor
                formData={blog.formData}
                setFormData={blog.setFormData}
                theme={theme}
                showContentImageUpload={blog.showContentImageUpload}
                setShowContentImageUpload={blog.setShowContentImageUpload}
                insertImageToContent={blog.insertImageToContent}
                contentTextareaRef={blog.contentTextareaRef}
                mode={editorMode}
                onModeChange={setEditorMode}
                contentError={contentError}
              />
            </section>
            <section
              id={`${formId}-publish`}
              data-part="publish"
              className="bl-part"
              hidden={part !== "publish"}
              aria-label="Publishing"
            >
              <BlogFormSettings
                formData={blog.formData}
                setFormData={blog.setFormData}
                theme={theme}
                part="publish"
              />
            </section>
          </form>
        </DetailDrawer>
      )}
    </div>
  );
};

export default BlogTab;
