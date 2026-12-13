import React, { useLayoutEffect, useRef } from "react";

type Props = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
  /** A one-line answer that wraps when long: Enter doesn't add a line. */
  singleLine?: boolean;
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
  ...rest
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    // scrollHeight leaves out the border; add it back so no scrollbar shows.
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + border}px`;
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
      ref={ref}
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
