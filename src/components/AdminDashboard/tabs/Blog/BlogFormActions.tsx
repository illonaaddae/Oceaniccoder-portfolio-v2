import React from "react";
import { LuExternalLink, LuSave, LuSend, LuTrash2 } from "react-icons/lu";

interface BlogFormActionsProps {
  theme: "light" | "dark";
  submitting: boolean;
  isEditing: boolean;
  /** Kept for callers; the drawer's Close button does this now. */
  onCancel?: () => void;
  onSendTest: () => void;
  /** The form these buttons submit; they sit in the drawer footer, outside it. */
  formId?: string;
  /** The live post, for a saved post with a slug. */
  viewHref?: string;
  onDelete?: () => void;
}

/**
 * The post drawer's footer: save, a test send to yourself, view and delete.
 * Closing is the drawer's own Close button and Escape, so there is no Cancel.
 */
export const BlogFormActions: React.FC<BlogFormActionsProps> = ({
  submitting,
  isEditing,
  onSendTest,
  formId,
  viewHref,
  onDelete,
}) => {
  const [testing, setTesting] = React.useState(false);

  const handleTest = async () => {
    // aria-disabled, not disabled: a disabled button drops keyboard focus.
    if (testing || submitting) return;
    setTesting(true);
    try {
      await onSendTest();
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <button
        type="submit"
        form={formId}
        className="rd-btn rd-btn-primary cw-btn"
        aria-disabled={submitting || undefined}
        aria-busy={submitting || undefined}
        onClick={(e) => {
          if (submitting) e.preventDefault();
        }}
      >
        <LuSave aria-hidden="true" />
        {submitting ? "Saving…" : isEditing ? "Save changes" : "Create post"}
      </button>
      {/* Sends the post as it stands to your own address only, so the real email
        can be checked in an inbox before it ever reaches the list. */}
      <button
        type="button"
        onClick={handleTest}
        aria-disabled={testing || submitting || undefined}
        className="rd-btn rd-btn-secondary cw-btn bl-squeeze"
      >
        <LuSend aria-hidden="true" />
        <span className="bl-btn-text">{testing ? "Sending test…" : "Send test email"}</span>
      </button>
      {viewHref && (
        <a
          href={viewHref}
          target="_blank"
          rel="noopener noreferrer"
          className="rd-btn rd-btn-secondary cw-btn bl-squeeze"
        >
          <LuExternalLink aria-hidden="true" />
          <span className="bl-btn-text">View on site</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} className="cw-delete lp-end bl-squeeze">
          <LuTrash2 aria-hidden="true" />
          <span className="bl-btn-text">Delete post</span>
        </button>
      )}
    </>
  );
};
