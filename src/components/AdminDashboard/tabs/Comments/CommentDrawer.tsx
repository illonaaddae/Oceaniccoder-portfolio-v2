import React from "react";
import {
  LuCalendar,
  LuEye,
  LuEyeOff,
  LuExternalLink,
  LuMail,
  LuMessageSquare,
  LuNewspaper,
  LuReply,
  LuTrash2,
} from "react-icons/lu";
import type { Comment } from "@/types";
import { DetailDrawer, DrawerSection } from "../../shell/DetailDrawer";
import { Facts, dateTime, initials } from "../shared/listKit";
import { isHidden } from "./commentView";

type Props = {
  comment: Comment | null;
  /** The comment this one answers, when it's a reply and still exists. */
  parent: Comment | null;
  postTitle: string;
  /** The post's slug; null when it has none, so there's no page to link. */
  postSlug: string | null;
  theme: "light" | "dark";
  busy: boolean;
  onClose: () => void;
  onToggle: (c: Comment) => void;
  onDelete: (c: Comment) => void;
};

/** One comment: who wrote it, on which post, what it answers, and hide or delete. */
export function CommentDrawer({
  comment,
  parent,
  postTitle,
  postSlug,
  theme,
  busy,
  onClose,
  onToggle,
  onDelete,
}: Props) {
  const hidden = comment ? isHidden(comment) : false;
  return (
    <DetailDrawer
      open={!!comment}
      onClose={onClose}
      theme={theme}
      lead={
        comment && (
          <span className="cw-avatar cw-avatar-lg" aria-hidden="true">
            {initials(comment.authorName)}
          </span>
        )
      }
      title={comment?.authorName}
      subtitle={comment ? `On “${postTitle}”` : undefined}
      footer={
        comment && (
          <>
            <button
              type="button"
              className={`rd-btn ${hidden ? "rd-btn-primary" : "rd-btn-secondary"} cw-btn`}
              aria-disabled={busy || undefined}
              onClick={() => onToggle(comment)}
            >
              {hidden ? (
                <>
                  <LuEye aria-hidden="true" /> Show on the site
                </>
              ) : (
                <>
                  <LuEyeOff aria-hidden="true" /> Hide from the site
                </>
              )}
            </button>
            {postSlug && (
              <a
                className="rd-btn rd-btn-secondary cw-btn"
                href={`/blog/${postSlug}`}
                target="_blank"
                rel="noreferrer"
              >
                <LuExternalLink aria-hidden="true" /> Open the post
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
            <button
              type="button"
              className="cw-delete lp-end"
              aria-disabled={busy || undefined}
              onClick={() => onDelete(comment)}
            >
              <LuTrash2 aria-hidden="true" /> Delete comment
            </button>
          </>
        )
      }
    >
      {comment && (
        <>
          <div className="cm-facts">
            <Facts
              label="About this comment"
              facts={[
                {
                  icon: LuCalendar,
                  label: "Posted",
                  value: dateTime(comment.$createdAt) || "Unknown",
                },
                {
                  icon: hidden ? LuEyeOff : LuEye,
                  label: "Status",
                  value: (
                    <span className="cw-status" data-tone={hidden ? "warn" : "ok"}>
                      {hidden ? "Hidden" : "On the site"}
                    </span>
                  ),
                },
                {
                  icon: LuMail,
                  label: "Email",
                  value: comment.authorEmail ? (
                    <a className="lp-mail" href={`mailto:${comment.authorEmail}`}>
                      {comment.authorEmail}
                    </a>
                  ) : (
                    "Not given"
                  ),
                },
              ]}
            />
          </div>

          {comment.parentId && (
            <DrawerSection icon={LuReply} title="Replying to">
              {parent ? (
                <p className="cm-parent">
                  <span className="cm-parent-by">{parent.authorName}</span>
                  {parent.content}
                </p>
              ) : (
                <p className="lp-hint">The comment it answered has been deleted.</p>
              )}
            </DrawerSection>
          )}

          <DrawerSection icon={LuMessageSquare} title="Their comment">
            <p className="lp-letter">{comment.content}</p>
            <p className="lp-hint cm-hint">
              {hidden
                ? "Hidden: readers of the post don't see it."
                : "Readers of the post see this now."}
            </p>
          </DrawerSection>

          {!postSlug && (
            <DrawerSection icon={LuNewspaper} title="The post">
              <p className="lp-hint">
                {postTitle} has no web address yet, so there's no page to open.
              </p>
            </DrawerSection>
          )}
        </>
      )}
    </DetailDrawer>
  );
}
