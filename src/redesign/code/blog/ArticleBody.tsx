import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { LuArrowUpRight } from "react-icons/lu";
import { bareLink, describeSource, resolveHref } from "./links";
import PostCodeBlock from "./PostCodeBlock";
import { readFence } from "./codeFence";
import "./prose.css";

type HastNode = { type: string; value?: string; children?: HastNode[] };

function textOf(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(textOf).join("");
}

// One look for every outside link that shows an address: a short action,
// on its own line, like "View project" on her benchmark site.
function ViewLink({ href, label, name }: { href: string; label: string; name: string }) {
  return (
    <a className="bl-view" href={href} target="_blank" rel="noopener noreferrer" aria-label={name}>
      {label}
      <LuArrowUpRight aria-hidden="true" />
    </a>
  );
}

export function ArticleBody({ content }: { content: string }) {
  const normalized = content
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\r\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/&ast;|&#42;|\\\*/g, "*");
  return (
    <div className="bl-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h2>{children}</h2>,
          // A link alone on its line gets the same short action as one in a sentence.
          p: ({ node, children }) => {
            const parts = (node?.children ?? []).filter(
              (c) => !(c.type === "text" && !c.value.trim()),
            );
            const only = parts.length === 1 && parts[0].type === "element" ? parts[0] : null;
            if (only?.tagName === "a") {
              const text = textOf(only);
              const href = resolveHref(
                typeof only.properties?.href === "string" ? only.properties.href : undefined,
                text,
              );
              const source = href && /^https?:/i.test(href) ? describeSource(href) : null;
              if (href && source) {
                const bare = bareLink(href, text);
                const words = text.trim();
                return (
                  <p className="bl-view-line">
                    <ViewLink
                      href={href}
                      label={bare?.label ?? words}
                      name={bare?.accessibleName ?? `${words}, ${source.host} (opens in a new tab)`}
                    />
                  </p>
                );
              }
            }
            return <p>{children}</p>;
          },
          a: ({ node, href, children }) => {
            const text = node ? textOf(node) : "";
            const safe = resolveHref(href, text);
            const bare = safe ? bareLink(safe, text) : null;
            if (safe && bare)
              return <ViewLink href={safe} label={bare.label} name={bare.accessibleName} />;
            return safe ? (
              <a
                href={safe}
                {...(/^https?:/i.test(safe)
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
              >
                {children}
              </a>
            ) : (
              <>{children}</>
            );
          },
          img: ({ src, alt }) =>
            src && /^(https?:|\/)/i.test(src) ? (
              <img src={src} alt={alt || ""} loading="lazy" decoding="async" />
            ) : null,
          // A fenced block: language bar, Copy button and Prism colours.
          pre: ({ node, children }) => {
            const inner = node?.children.find((c) => c.type === "element" && c.tagName === "code");
            if (!inner || inner.type !== "element")
              return <pre className="bl-code">{children}</pre>;
            const className = inner.properties?.className;
            const fence = readFence(
              Array.isArray(className) ? className.join(" ") : undefined,
              textOf(inner),
            );
            return <PostCodeBlock code={fence.code} language={fence.language} />;
          },
          // Only inline code reaches here (fenced blocks are drawn by `pre`).
          code: ({ children }) => <code>{children}</code>,
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
