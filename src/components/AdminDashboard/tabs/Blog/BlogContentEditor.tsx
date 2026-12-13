import React, { useCallback, useState } from "react";
import { LuEye, LuImage, LuPencil } from "react-icons/lu";
import { BlogPost } from "@/types";
import { ImageUpload } from "../../ImageUpload";
import { MarkdownRenderer } from "@/components/BlogPost/MarkdownRenderer";
import { MarkdownToolbar } from "./MarkdownToolbar";
import { applyMarkdown, tabIndentsHere, ToolbarAction, TOOLBAR_SHORTCUTS } from "./markdownActions";
import { looksLikeUrl } from "../../../../utils/linkHref";

interface BlogContentEditorProps {
  formData: Partial<BlogPost>;
  setFormData: (data: Partial<BlogPost>) => void;
  theme: "light" | "dark";
  showContentImageUpload: boolean;
  setShowContentImageUpload: (show: boolean) => void;
  insertImageToContent: (url: string) => void;
  contentTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Write or Preview, when the form needs to switch back to Write itself. */
  mode?: "write" | "preview";
  onModeChange?: (mode: "write" | "preview") => void;
  /** Set when a save was tried with no content. */
  contentError?: string | null;
}

export const BlogContentEditor: React.FC<BlogContentEditorProps> = ({
  formData,
  setFormData,
  theme,
  showContentImageUpload,
  setShowContentImageUpload,
  insertImageToContent,
  contentTextareaRef,
  mode: modeProp,
  onModeChange,
  contentError,
}) => {
  const [ownMode, setOwnMode] = useState<"write" | "preview">("write");
  const mode = modeProp ?? ownMode;
  const setMode = onModeChange ?? setOwnMode;
  const isDark = theme === "dark";
  const content = formData.content || "";

  const runAction = useCallback(
    (action: ToolbarAction) => {
      const textarea = contentTextareaRef.current;
      if (!textarea) return;

      let linkUrl: string | undefined;
      if (action === "link") {
        const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
        linkUrl = looksLikeUrl(selected)
          ? selected
          : (window.prompt("Enter the link URL", "https://") ?? undefined);
        if (!linkUrl?.trim()) return;
      }

      const next = applyMarkdown(
        action,
        {
          value: textarea.value,
          selectionStart: textarea.selectionStart,
          selectionEnd: textarea.selectionEnd,
        },
        linkUrl,
      );

      setFormData({ ...formData, content: next.value });
      // React re-renders from state, so the caret has to be restored after
      // that paint or the browser drops it to the end of the field.
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(next.selectionStart, next.selectionEnd);
      });
    },
    [contentTextareaRef, formData, setFormData],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Tab nests list items only where that is plainly meant (see
    // tabIndentsHere); Shift+Tab only when there is something to outdent.
    // Everywhere else Tab moves focus, so the editor is never a keyboard trap.
    if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      const sel = {
        value: el.value,
        selectionStart: el.selectionStart,
        selectionEnd: el.selectionEnd,
      };
      if (e.shiftKey) {
        if (applyMarkdown("outdent", sel).value === el.value) return;
      } else if (!tabIndentsHere(el.value, el.selectionStart, el.selectionEnd)) {
        return;
      }
      e.preventDefault();
      runAction(e.shiftKey ? "outdent" : "indent");
      return;
    }

    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const action = TOOLBAR_SHORTCUTS[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    runAction(action);
  };

  return (
    <div className="lp-form-field bl-span">
      <div className="bl-editor-head">
        <label htmlFor="bl-content" className="lp-label">
          Content <span className="cw-meta">(Markdown)</span>
        </label>
        <div className="dash-pills" role="group" aria-label="Editor">
          <button
            type="button"
            className="dash-pill"
            aria-pressed={mode === "write"}
            onClick={() => setMode("write")}
          >
            <LuPencil aria-hidden="true" /> Write
          </button>
          <button
            type="button"
            className="dash-pill"
            aria-pressed={mode === "preview"}
            onClick={() => setMode("preview")}
          >
            <LuEye aria-hidden="true" /> Preview
          </button>
          <button
            type="button"
            className="dash-pill"
            aria-expanded={showContentImageUpload}
            aria-controls="bl-insert-image"
            onClick={() => {
              // An image goes in at the caret, so it needs the text in view.
              if (!showContentImageUpload) setMode("write");
              setShowContentImageUpload(!showContentImageUpload);
            }}
          >
            <LuImage aria-hidden="true" /> Insert image
          </button>
        </div>
      </div>

      {showContentImageUpload && (
        <div id="bl-insert-image" className="bl-insert">
          <p className="cw-meta">
            Upload an image to insert into your content. The image markdown will be added at your
            cursor position.
          </p>
          <ImageUpload
            value=""
            onChange={(url) => {
              if (url) insertImageToContent(url);
            }}
            label=""
            theme={theme}
          />
        </div>
      )}

      {/* The textarea stays mounted while previewing: it is the required
        field, and images are inserted at its caret. */}
      <div className="bl-write" hidden={mode !== "write"}>
        <MarkdownToolbar onAction={runAction} theme={theme} />
        <textarea
          id="bl-content"
          ref={contentTextareaRef}
          required={mode === "write"}
          value={content}
          onChange={(e) => setFormData({ ...formData, content: e.target.value })}
          onKeyDown={handleKeyDown}
          rows={16}
          className="dash-field bl-content"
          placeholder={"Start writing. Select text and use the buttons above to format it."}
          aria-invalid={contentError ? true : undefined}
          aria-describedby={contentError ? "bl-content-error bl-content-hint" : "bl-content-hint"}
        />
        <p id="bl-content-hint" className="cw-meta">
          Tab nests a list item when the caret is just after its bullet; elsewhere it moves on.
        </p>
      </div>
      {contentError && (
        <p id="bl-content-error" className="lp-field-error">
          {contentError}
        </p>
      )}
      {mode === "preview" && (
        <div className="bl-preview">
          {content.trim() ? (
            // The public post page renders through this exact component, so
            // what shows here is what readers get — not an approximation.
            <MarkdownRenderer content={content} isDark={isDark} />
          ) : (
            <p className="cw-meta bl-preview-empty">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  );
};
