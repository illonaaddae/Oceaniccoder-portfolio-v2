import React, { useEffect, useRef } from "react";
import { LuArrowLeft, LuArrowRight } from "react-icons/lu";
import { revealPage } from "@/redesign/code/Pager";
import "@/redesign/code/pager.css";
import "./pagination.css";

interface PaginationProps {
  /** 1-based current page. */
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** Kept for callers; the bar takes its colours from the page's theme. */
  theme?: "light" | "dark";
  /** Kept for callers; the site's pager has no numbered window. */
  maxSlots?: number;
  /** Kept for callers. */
  divider?: boolean;
  /** Names the bar for screen readers (default "Pages"). */
  label?: string;
  className?: string;
}

/** The first row a keyboard user lands on after a page change. */
const FIRST_ROW = "[role='list'] > li :is(button, a), tbody tr :is(button, a)";

/**
 * The dashboard's lists a page at a time, in the site's pager: Previous ·
 * Page 2 of 4 · Next (redesign/code/Pager.tsx), with which rows are showing
 * under it. A page change glides back to the list's top and moves focus to
 * its first row, as on the site.
 */
export const Pagination: React.FC<PaginationProps> = ({
  page,
  totalItems,
  pageSize,
  onPageChange,
  label = "Pages",
  className = "",
}) => {
  const nav = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const list = nav.current?.previousElementSibling;
    if (list instanceof HTMLElement) revealPage(list, FIRST_ROW);
  }, [page]);

  if (totalPages <= 1) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const go = (to: number) => {
    if (to < 1 || to > totalPages || to === page) return;
    moved.current = true;
    onPageChange(to);
  };

  return (
    <nav ref={nav} className={`pager dash-pager ${className}`.trim()} aria-label={label}>
      <button
        type="button"
        className="rd-btn rd-btn-secondary"
        onClick={() => go(page - 1)}
        disabled={page === 1}
      >
        <LuArrowLeft aria-hidden="true" /> Previous
      </button>
      <p className="pager-at" role="status">
        <span className="mono">
          Page {page} of {totalPages}
        </span>
        <span className="dash-pager-rows">
          Showing {start}–{end} of {totalItems}
        </span>
      </p>
      <button
        type="button"
        className="rd-btn rd-btn-secondary"
        onClick={() => go(page + 1)}
        disabled={page === totalPages}
      >
        Next <LuArrowRight aria-hidden="true" />
      </button>
    </nav>
  );
};

export default Pagination;
