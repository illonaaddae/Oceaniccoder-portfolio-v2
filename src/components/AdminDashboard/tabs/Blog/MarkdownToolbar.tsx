import React from "react";
import {
  LuBold,
  LuItalic,
  LuStrikethrough,
  LuCode,
  LuHeading2,
  LuHeading3,
  LuTextQuote,
  LuList,
  LuListOrdered,
  LuLink,
  LuSquareCode,
  LuListChecks,
  LuIndentIncrease,
  LuIndentDecrease,
} from "react-icons/lu";
import { ToolbarAction, TOOLBAR_LABELS } from "./markdownActions";

interface MarkdownToolbarProps {
  onAction: (action: ToolbarAction) => void;
  theme: "light" | "dark";
  disabled?: boolean;
}

/** Shortcuts the textarea answers to, for screen readers (title is not reliably read). */
const KEYS: Partial<Record<ToolbarAction, string>> = {
  bold: "Meta+B Control+B",
  italic: "Meta+I Control+I",
  link: "Meta+K Control+K",
};

/** Groups are separated by a divider so related controls read together. */
const GROUPS: { action: ToolbarAction; icon: React.ReactNode; hint?: string }[][] = [
  [
    { action: "bold", icon: <LuBold />, hint: "⌘B" },
    { action: "italic", icon: <LuItalic />, hint: "⌘I" },
    { action: "strikethrough", icon: <LuStrikethrough /> },
  ],
  [
    { action: "h2", icon: <LuHeading2 /> },
    { action: "h3", icon: <LuHeading3 /> },
  ],
  [
    { action: "ul", icon: <LuList /> },
    { action: "ol", icon: <LuListOrdered /> },
    { action: "tasklist", icon: <LuListChecks /> },
    { action: "quote", icon: <LuTextQuote /> },
  ],
  [
    { action: "outdent", icon: <LuIndentDecrease />, hint: "⇧Tab" },
    { action: "indent", icon: <LuIndentIncrease />, hint: "Tab" },
  ],
  [
    { action: "link", icon: <LuLink />, hint: "⌘K" },
    { action: "code", icon: <LuCode /> },
    { action: "codeblock", icon: <LuSquareCode /> },
  ],
];

export const MarkdownToolbar: React.FC<MarkdownToolbarProps> = ({ onAction, disabled = false }) => {
  return (
    // A group, not a toolbar: role=toolbar promises arrow-key movement between buttons.
    <div className="bl-toolbar" role="group" aria-label="Formatting">
      {GROUPS.map((group, groupIndex) => (
        <React.Fragment key={group[0].action}>
          {groupIndex > 0 && <span aria-hidden="true" className="bl-tool-sep" />}
          {group.map(({ action, icon, hint }) => (
            <button
              key={action}
              type="button"
              // Buttons inside a form default to type submit; without this,
              // clicking Bold would publish the post.
              disabled={disabled}
              // Keeps focus (and the selection) in the textarea, so the action
              // applies to what is actually selected.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAction(action)}
              title={hint ? `${TOOLBAR_LABELS[action]} (${hint})` : TOOLBAR_LABELS[action]}
              aria-label={TOOLBAR_LABELS[action]}
              aria-keyshortcuts={KEYS[action]}
              className="bl-tool"
            >
              {icon}
            </button>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
};
