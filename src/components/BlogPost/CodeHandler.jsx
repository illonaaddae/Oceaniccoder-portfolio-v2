import React from "react";
import { CodeBlock } from "./CodeBlock";
import { detectLanguage } from "../../lib/prismLight";

/**
 * ReactMarkdown `code` override — renders fenced blocks via CodeBlock
 * and inline code with themed styling.
 */
export const createCodeHandler = (isDark) =>
  function CodeHandler(props) {
    const { children, className, node: _node, ...rest } = props;
    const isInline = !className && !String(children).includes("\n");
    const match = /language-(\w+)/.exec(className || "");
    let language = match ? match[1] : "";

    if (!language && !isInline) {
      language = detectLanguage(String(children));
    }

    return !isInline ? (
      <CodeBlock language={language} isDark={isDark}>
        {children}
      </CodeBlock>
    ) : (
      <code
        className={`px-2 py-0.5 rounded text-sm font-mono ${
          isDark ? "bg-white/10 text-oceanic-400" : "bg-gray-100 text-oceanic-600"
        }`}
        {...rest}
      >
        {children}
      </code>
    );
  };
