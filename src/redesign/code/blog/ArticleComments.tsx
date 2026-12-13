import { useId, useRef, type FormEvent } from "react";
import { LuLoaderCircle } from "react-icons/lu";
import TurnstileSlot from "@/components/TurnstileSlot";
import { useComments } from "@/components/Comments/useComments";
import type { Comment } from "@/types";

function when(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.valueOf())) return null;
  return {
    iso: d.toISOString(),
    text: d.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" }),
  };
}

function initial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "?";
}

/**
 * Comments under an article, in the redesign's style. Same data path as the
 * live site (useComments: load by post, create with a Turnstile token); only
 * the presentation is new. One form: "Reply" points it at a comment.
 */
export default function ArticleComments({ postId }: { postId: string }) {
  const id = useId();
  const {
    loading,
    submitting,
    replyingTo,
    setReplyingTo,
    toast,
    form,
    setForm,
    topLevelComments,
    getReplies,
    handleSubmit,
    turnstile,
  } = useComments(postId);
  const textarea = useRef<HTMLTextAreaElement>(null);

  const all = topLevelComments.reduce((n, c) => n + 1 + getReplies(c.$id).length, 0);
  const replyTarget = replyingTo
    ? [...topLevelComments, ...topLevelComments.flatMap((c) => getReplies(c.$id))].find(
        (c) => c.$id === replyingTo,
      )
    : undefined;
  const canPost = Boolean(form.authorName.trim() && form.content.trim()) && !submitting;

  function reply(c: Comment) {
    setReplyingTo(c.$id);
    textarea.current?.focus();
    textarea.current?.scrollIntoView({ block: "center" });
  }

  function onSubmit(e: FormEvent) {
    handleSubmit(e, replyingTo ?? undefined);
  }

  return (
    <section className="bl-talk" aria-labelledby={`${id}-title`}>
      <header className="bl-talk-head">
        <h2 id={`${id}-title`}>Comments</h2>
        {!loading && <span className="bl-talk-count">{all}</span>}
      </header>

      {loading ? (
        <div className="bl-talk-skeleton" role="status" aria-label="Loading comments">
          <span />
          <span />
          <span />
        </div>
      ) : topLevelComments.length === 0 ? (
        <p className="bl-talk-empty">No comments yet. Start the conversation below.</p>
      ) : (
        <ol className="bl-talk-list">
          {topLevelComments.map((c) => (
            <li key={c.$id}>
              <CommentRow comment={c} onReply={reply} />
              {getReplies(c.$id).length > 0 && (
                <ol className="bl-talk-replies">
                  {getReplies(c.$id).map((r) => (
                    <li key={r.$id}>
                      <CommentRow comment={r} onReply={() => reply(c)} />
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      )}

      <form className="bl-talk-form" onSubmit={onSubmit} aria-labelledby={`${id}-form`}>
        <h3 id={`${id}-form`}>
          {replyTarget ? `Reply to ${replyTarget.authorName}` : "Leave a comment"}
        </h3>
        {replyTarget && (
          <p className="bl-talk-replying">
            <span className="bl-talk-quote">{replyTarget.content}</span>
            <button type="button" className="bl-talk-text-btn" onClick={() => setReplyingTo(null)}>
              Cancel reply
            </button>
          </p>
        )}
        <div className="bl-talk-pair">
          <div className="hl-field">
            <label htmlFor={`${id}-name`} className="hl-label">
              Name
            </label>
            <input
              id={`${id}-name`}
              className="hl-input"
              autoComplete="name"
              maxLength={80}
              required
              value={form.authorName}
              onChange={(e) => setForm((f) => ({ ...f, authorName: e.target.value }))}
            />
          </div>
          <div className="hl-field">
            <div className="hl-label-row">
              <label htmlFor={`${id}-email`} className="hl-label">
                Email
              </label>
              <span className="hl-hint">Optional, never shown</span>
            </div>
            <input
              id={`${id}-email`}
              type="email"
              className="hl-input"
              autoComplete="email"
              maxLength={254}
              value={form.authorEmail}
              onChange={(e) => setForm((f) => ({ ...f, authorEmail: e.target.value }))}
            />
          </div>
        </div>
        <div className="hl-field">
          <label htmlFor={`${id}-body`} className="hl-label">
            Comment
          </label>
          <textarea
            id={`${id}-body`}
            ref={textarea}
            className="hl-input hl-textarea"
            rows={4}
            maxLength={2000}
            required
            value={form.content}
            onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
          />
        </div>
        <TurnstileSlot turnstile={turnstile} />
        <div className="bl-talk-actions">
          <button
            type="submit"
            className="rd-btn rd-btn-primary"
            disabled={!canPost}
            aria-busy={submitting || undefined}
          >
            {submitting && <LuLoaderCircle className="hl-spin" aria-hidden="true" />}
            {submitting ? "Posting…" : replyTarget ? "Post reply" : "Post comment"}
          </button>
          <p className="bl-talk-status" role="status" aria-live="polite">
            {toast?.type === "success" && "Posted. Thanks for adding to it."}
          </p>
        </div>
        {toast?.type === "error" && (
          <p className="bl-talk-error" role="alert">
            Your comment wasn&rsquo;t posted. Please try again.
          </p>
        )}
      </form>
    </section>
  );
}

function CommentRow({ comment, onReply }: { comment: Comment; onReply: (c: Comment) => void }) {
  const date = when(comment.$createdAt);
  return (
    <article className="bl-talk-item">
      <span className="bl-talk-mark" aria-hidden="true">
        {initial(comment.authorName)}
      </span>
      <div className="bl-talk-body">
        <p className="bl-talk-meta">
          <strong>{comment.authorName}</strong>
          {date && <time dateTime={date.iso}>{date.text}</time>}
        </p>
        <p className="bl-talk-text">{comment.content}</p>
        <button type="button" className="bl-talk-text-btn" onClick={() => onReply(comment)}>
          Reply<span className="sr-only"> to {comment.authorName}</span>
        </button>
      </div>
    </article>
  );
}
