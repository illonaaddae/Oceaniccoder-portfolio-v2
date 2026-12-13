import React, { useCallback, useState } from "react";
import { LuEye, LuImage, LuPencil } from "react-icons/lu";
import { BlogPost } from "@/types";
import { ImageUpload } from "../../ImageUpload";
import { MarkdownRenderer } from "@/components/BlogPost/MarkdownRenderer";
import { MarkdownToolbar } from "./MarkdownToolbar";
import { applyMarkdown, isOnListLine, ToolbarAction, TOOLBAR_SHORTCUTS } from "./markdownActions";
import { looksLikeUrl } from "../../../../utils/linkHref";

interface BlogContentEditorProps {
  formData: Partial<BlogPost>;
  setFormData: (data: Partial<BlogPost>) => void;
  theme: "light" | "dark";
  showContentImageUpload: boolean;
  setShowContentImageUpload: (show: boolean) => void;
  insertImageToContent: (url: string) => void;
  contentTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export const BlogContentEditor: React.FC<BlogContentEditorProps> = ({
  formData,
  setFormData,
  theme,
  showContentImageUpload,
  setShowContentImageUpload,
  insertImageToContent,
  contentTextareaRef,
}) => {
  const [mode, setMode] = useState<"write" | "preview">("write");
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
    // Tab nests list items — but only on a list line. Anywhere else it keeps
    // its normal job of moving focus, so the editor is never a keyboard trap.
    if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      if (!isOnListLine(el.value, el.selectionStart)) return;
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
            onClick={() => setShowContentImageUpload(!showContentImageUpload)}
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

      {mode === "write" ? (
        <div className="bl-write">
          <MarkdownToolbar onAction={runAction} theme={theme} />
          <textarea
            id="bl-content"
            ref={contentTextareaRef}
            required
            value={content}
            onChange={(e) => setFormData({ ...formData, content: e.target.value })}
            onKeyDown={handleKeyDown}
            rows={16}
            className="dash-field bl-content"
            placeholder={"Start writing. Select text and use the buttons above to format it."}
          />
        </div>
      ) : (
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
