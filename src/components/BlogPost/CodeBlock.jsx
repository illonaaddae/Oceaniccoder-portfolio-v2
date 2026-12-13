import React, { useState } from "react";
import { FaCopy, FaCheck } from "react-icons/fa";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";
import oneLight from "react-syntax-highlighter/dist/esm/styles/prism/one-light";
// Prism with only the languages this blog needs, shared with the public post page.
import SyntaxHighlighter from "../../lib/prismLight";

/**
 * Fenced code block with language badge and copy-to-clipboard button.
 * Uses PrismLight so only registered languages are bundled.
 */
const CodeBlock = React.memo(({ language, children, isDark }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(String(children).replace(/\n$/, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  return (
    <div className="relative group my-6">
      {language && (
        <div
          className={`absolute top-0 left-4 -translate-y-1/2 px-3 py-1 text-xs font-medium rounded-full border ${
            isDark
              ? "bg-oceanic-500/20 text-oceanic-400 border-oceanic-500/30"
              : "bg-oceanic-100 text-oceanic-700 border-oceanic-300"
          }`}
        >
          {language}
        </div>
      )}

      <button
        onClick={handleCopy}
        className={`absolute top-3 right-3 p-2 rounded-lg transition-all opacity-0 group-hover:opacity-100 ${
          isDark
            ? "bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white"
            : "bg-black/5 hover:bg-black/10 text-gray-500 hover:text-gray-800"
        }`}
        title="Copy code"
      >
        {copied ? <FaCheck className="text-success-500" /> : <FaCopy className="text-sm" />}
      </button>

      <SyntaxHighlighter
        style={isDark ? oneDark : oneLight}
        language={language || "text"}
        PreTag="div"
        customStyle={{
          margin: 0,
          borderRadius: "0.75rem",
          padding: "1.5rem 1rem",
          paddingTop: language ? "2rem" : "1.5rem",
          fontSize: "0.875rem",
          background: isDark ? "rgba(0, 0, 0, 0.4)" : "rgba(249, 250, 251, 1)",
          border: isDark ? "1px solid rgba(255, 255, 255, 0.1)" : "1px solid rgba(0, 0, 0, 0.1)",
        }}
        codeTagProps={{
          style: {
            fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
          },
        }}
      >
        {String(children).replace(/\n$/, "")}
      </SyntaxHighlighter>
    </div>
  );
});

CodeBlock.displayName = "CodeBlock";
export { CodeBlock };
