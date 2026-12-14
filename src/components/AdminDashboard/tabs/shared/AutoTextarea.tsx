import React, { useLayoutEffect, useRef } from "react";

type Props = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
  /** A one-line answer that wraps when long: Enter doesn't add a line. */
  singleLine?: boolean;
  /** React 19 passes ref as a prop; the caller's ref and ours both get the node. */
  ref?: React.Ref<HTMLTextAreaElement>;
};

/**
 * A textarea as tall as its text, so long writing (a case study's Solution)
 * is read and edited in the drawer's one scroll, never in a small box that
 * scrolls inside it. `rows` is the height when nearly empty.
 */
export function AutoTextarea({
  value,
  className,
  rows,
  onChange,
  onKeyDown,
  singleLine = false,
  ref: outerRef,
  ...rest
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const setRef = (node: HTMLTextAreaElement | null) => {
    ref.current = node;
    if (typeof outerRef === "function") outerRef(node);
    else if (outerRef)
      (outerRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
  };

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    // Collapsing to measure can clamp the drawer's scroll for a moment, which
    // jumps the page while typing in a long post: hold it where it was.
    const scroller = el.closest<HTMLElement>(".dd-body");
    const top = scroller?.scrollTop;
    el.style.height = "auto";
    // scrollHeight leaves out the border; add it back so no scrollbar shows.
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + border}px`;
    if (scroller && top !== undefined) scroller.scrollTop = top;
  };

  useLayoutEffect(fit, [value]);
  // A narrower drawer wraps more lines: refit when the width changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <textarea
      ref={setRef}
      rows={rows ?? (singleLine ? 1 : 2)}
      value={value}
      onChange={onChange}
      onKeyDown={(e) => {
        if (singleLine && e.key === "Enter") e.preventDefault();
        onKeyDown?.(e);
      }}
      className={`${className ?? ""} lp-autogrow${singleLine ? " lp-textarea lp-oneline" : ""}`}
      {...rest}
    />
  );
}
