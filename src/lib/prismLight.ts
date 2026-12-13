/*
 * Prism (light build) with only the languages a developer blog needs, shared
 * by the admin preview (components/BlogPost/CodeBlock.jsx) and the public
 * post page (redesign/code/blog/PostCodeBlock.tsx). Registering only these
 * keeps the highlighter chunk ~30 kB gzipped (~105 kB raw) instead of ~650 kB.
 *
 * It carries no theme: each caller brings its own look.
 */
import SyntaxHighlighter from "react-syntax-highlighter/dist/esm/prism-light";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import jsx from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import tsx from "react-syntax-highlighter/dist/esm/languages/prism/tsx";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import scss from "react-syntax-highlighter/dist/esm/languages/prism/scss";
import markup from "react-syntax-highlighter/dist/esm/languages/prism/markup"; // HTML & XML
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import sql from "react-syntax-highlighter/dist/esm/languages/prism/sql";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";
import markdown from "react-syntax-highlighter/dist/esm/languages/prism/markdown";
import rust from "react-syntax-highlighter/dist/esm/languages/prism/rust";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import java from "react-syntax-highlighter/dist/esm/languages/prism/java";
import csharp from "react-syntax-highlighter/dist/esm/languages/prism/csharp";
import cpp from "react-syntax-highlighter/dist/esm/languages/prism/cpp";
import docker from "react-syntax-highlighter/dist/esm/languages/prism/docker";
import graphql from "react-syntax-highlighter/dist/esm/languages/prism/graphql";

const GRAMMARS = {
  javascript,
  typescript,
  jsx,
  tsx,
  bash,
  css,
  scss,
  markup,
  json,
  python,
  sql,
  yaml,
  markdown,
  rust,
  go,
  java,
  csharp,
  cpp,
  docker,
  graphql,
} as const;

/** Common fence names for the registered languages. */
const ALIASES: Record<string, keyof typeof GRAMMARS> = {
  js: "javascript",
  ts: "typescript",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  html: "markup",
  xml: "markup",
  svg: "markup",
  py: "python",
  yml: "yaml",
  md: "markdown",
  rs: "rust",
  golang: "go",
  cs: "csharp",
  "c#": "csharp",
  "c++": "cpp",
  dockerfile: "docker",
  gql: "graphql",
};

/** Names that mean "no highlighting" but are still a language label. */
const PLAIN = new Set(["text", "plaintext", "txt"]);

for (const [name, grammar] of Object.entries(GRAMMARS)) {
  // prism-light registers a grammar under its own name and built-in aliases;
  // the name argument is ignored.
  SyntaxHighlighter.registerLanguage(name, grammar);
}
// Teach Prism the extra fence names too, so callers that pass the raw fence
// name (the admin preview) still get colours.
for (const [alias, name] of Object.entries(ALIASES)) {
  SyntaxHighlighter.alias(name, [alias]);
}

/**
 * The registered Prism language for a fence name (any case), "text" for a
 * plain-text name, or null when it isn't a language this blog knows.
 */
export function resolveLanguage(name: string | null | undefined): string | null {
  const key = name?.trim().toLowerCase();
  if (!key) return null;
  if (key in GRAMMARS) return key;
  if (key in ALIASES) return ALIASES[key];
  if (PLAIN.has(key)) return "text";
  return null;
}

/**
 * A guess for an unlabelled block, from a few telltale words. Rough on
 * purpose: it only picks the colours.
 */
export function detectLanguage(code: string): string {
  if (
    code.includes("import ") ||
    code.includes("export ") ||
    code.includes("const ") ||
    code.includes("function ")
  ) {
    return "javascript";
  }
  if (code.includes("def ") || code.includes("print(")) return "python";
  if (code.includes("<html") || code.includes("<div") || code.includes("</")) return "html";
  if (code.includes("{") && code.includes(":") && code.includes(";")) return "css";
  return "";
}

export default SyntaxHighlighter;
