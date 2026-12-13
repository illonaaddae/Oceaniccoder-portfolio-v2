/* global HTMLMetaElement */
import { useLayoutEffect, useRef } from "react";

/**
 * The edges of the page follow the site's theme: html and body take the
 * page colour (--bg) and the colour scheme, so overscroll, scrollbars and
 * native controls match, and the browser bar (<meta name="theme-color">)
 * takes the same colour. The colour is read from the page's tokens, never
 * written here. On leaving the site (a client page, the dashboard) every
 * value goes back to what it was. Returns the ref for the page's .rd root.
 */
export function usePageEdges(mode: "light" | "dark") {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = ref.current;
    if (!page) return undefined;
    const html = document.documentElement;
    const { body } = document;
    const styles = window.getComputedStyle(page);
    const bg = styles.getPropertyValue("--bg").trim() || styles.backgroundColor;
    const before = {
      html: html.style.backgroundColor,
      body: body.style.backgroundColor,
      scheme: html.style.colorScheme,
    };
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const added = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const content = meta.content;

    html.style.backgroundColor = bg;
    body.style.backgroundColor = bg;
    html.style.colorScheme = mode;
    meta.content = bg;

    return () => {
      html.style.backgroundColor = before.html;
      body.style.backgroundColor = before.body;
      html.style.colorScheme = before.scheme;
      if (added) meta.remove();
      else meta.content = content;
    };
  }, [mode]);
  return ref;
}
