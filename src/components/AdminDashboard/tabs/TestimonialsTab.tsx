import React, { useCallback, useMemo, useRef, useState } from "react";
import { LuChevronRight, LuHourglass, LuMailPlus, LuPlus, LuQuote, LuStar } from "react-icons/lu";
import type { Testimonial } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import {
  FILTERS,
  FILTER_LABELS,
  averageRating,
  compareTestimonials,
  inFilter,
  isWaiting,
  matchesSearch,
  roleLine,
  type SortKey,
  type TestimonialFilter,
} from "./Testimonials/testimonialView";
import {
  Kpi,
  KpiRow,
  Pills,
  SearchBox,
  initials,
  shortDate,
  snippet,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import { RequestDrawer } from "./Testimonials/RequestDrawer";
import { RequestsSection, useTestimonialRequests } from "./Testimonials/RequestsSection";
import "./Testimonials/testimonials.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "who", label: "Who", asc: "A to Z", desc: "Z to A" },
  { key: "rating", label: "Rating", asc: "lowest first", desc: "highest first" },
  { key: "status", label: "Status", asc: "waiting first", desc: "published first" },
  { key: "added", label: "Added", asc: "oldest first", desc: "newest first" },
];

interface TestimonialsTabProps {
  theme: "light" | "dark";
  loading: boolean;
  testimonials: Testimonial[];
  onEdit?: (testimonial: Testimonial) => void;
  onShowForm?: () => void;
  isReadOnly?: boolean;
}

/** Their photo, or their initials. Decorative: the name is beside it. */
function Avatar({ t }: { t: Testimonial }) {
  const [failed, setFailed] = useState(false);
  if (t.image && !failed)
    return (
      <img
        className="cw-avatar ts-photo"
        src={t.image}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    );
  return (
    <span className="cw-avatar" aria-hidden="true">
      {initials(t.name)}
    </span>
  );
}

/** Five stars, the given number filled; read as "rated 4 of 5". */
function Stars({ n }: { n?: number }) {
  const rating = Math.max(0, Math.min(5, Math.round(n ?? 0)));
  return (
    <span className="ts-rated">
      <span className="sr-only">, rated {rating} of 5</span>
      <span aria-hidden="true" className="ts-rated-stars">
        {[1, 2, 3, 4, 5].map((i) => (
          <LuStar key={i} data-on={i <= rating || undefined} />
        ))}
      </span>
    </span>
  );
}

export const TestimonialsTab: React.FC<TestimonialsTabProps> = ({
  theme,
  loading,
  testimonials,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [filter, setFilter] = useState<TestimonialFilter>("all");
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);
  // The requests are private: the public read-only dashboard never loads them.
  const asks = useTestimonialRequests(!isReadOnly, testimonials.length);

  const searched = useMemo(
    () => testimonials.filter((t) => matchesSearch(t, search)),
    [testimonials, search],
  );
  const filtered = useMemo(() => searched.filter((t) => inFilter(t, filter)), [searched, filter]);

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareTestimonials,
    initial: { key: "added", dir: "desc" },
    startsAsc: ["who", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: TestimonialFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const waiting = testimonials.filter(isWaiting).length;
  const featured = testimonials.filter((t) => t.featured).length;
  const count = (f: TestimonialFilter) => searched.filter((t) => inFilter(t, f)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && testimonials.length === 0;
  const canEdit = !isReadOnly && !!onEdit;

  const lede = firstLoad
    ? "Loading testimonials…"
    : waiting > 0
      ? `${waiting} waiting for your approval`
      : `${testimonials.length - waiting} on the site`;

  const rowBody = (t: Testimonial) => (
    <>
      <span className="cw-who">
        <Avatar t={t} />
        <span className="cw-who-text">
          <span className="cw-name">
            {t.name}
            {t.featured && (
              <span className="ts-feat">
                <LuStar aria-hidden="true" />
                <span className="sr-only">, featured</span>
              </span>
            )}
          </span>
          {roleLine(t) && (
            <span className="cw-meta">
              <span className="sr-only">, </span>
              {roleLine(t)}
            </span>
          )}
          <span className="cw-meta ts-quote">
            <span className="sr-only">, </span>
            {snippet(t.content, 140)}
          </span>
        </span>
      </span>
      <span className="cw-cell ts-rating-cell">
        <Stars n={t.rating} />
      </span>
      <span className="cw-status" data-tone={isWaiting(t) ? "warn" : "ok"}>
        <span className="sr-only">, status </span>
        {isWaiting(t) ? "Waiting" : "Published"}
      </span>
      <span className="cw-cell cw-date lp-date">
        <span className="sr-only">, added </span>
        {shortDate(t.$createdAt)}
      </span>
    </>
  );

  return (
    <div className="cw lp ts">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Testimonials</h1>
          <p className="cw-lede">{lede}</p>
        </div>
        {!isReadOnly && onShowForm && (
          <div className="cw-head-actions">
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={() => setAsking(true)}
            >
              <LuMailPlus aria-hidden="true" /> Request a testimonial
            </button>
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> New testimonial
            </button>
          </div>
        )}
      </header>

      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuQuote} label="Testimonials">
          {testimonials.length}
        </Kpi>
        <Kpi icon={LuHourglass} label="Waiting" tone={waiting ? "warn" : undefined}>
          {waiting}
        </Kpi>
        <Kpi icon={LuStar} label="Featured">
          {featured}
        </Kpi>
        <Kpi icon={LuStar} label="Average rating">
          {averageRating(testimonials)}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show testimonials"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search testimonials"
          value={search}
          onChange={changeSearch}
          placeholder="Name, role, company or words they used"
        />
        {sorting.bar}
      </div>

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuQuote />
          </span>
          <p className="cw-empty-title">
            {testimonials.length === 0
              ? "No testimonials yet"
              : search
                ? "No testimonials match your search"
                : filter === "waiting"
                  ? "Nothing waiting for approval"
                  : `No ${FILTER_LABELS[filter].toLowerCase()} testimonials`}
          </p>
          {testimonials.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first testimonial
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols ts-cols" role="group" aria-label="Sort testimonials">
              {sorting.head("who")}
              {sorting.head("rating")}
              {sorting.head("status")}
              {sorting.head("added")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Testimonials">
              {pageItems.map((t) => (
                <li key={t.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row ts-row"
                      data-new={isWaiting(t) || undefined}
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(t)}
                    >
                      {rowBody(t)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row ts-row">{rowBody(t)}</div>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}

      {!isReadOnly && (
        <>
          <RequestsSection
            requests={asks.requests}
            error={asks.error}
            onDismissError={asks.clearError}
            testimonials={testimonials}
            onOpen={canEdit ? onEdit : undefined}
          />
          <RequestDrawer
            open={asking}
            theme={theme}
            onClose={() => setAsking(false)}
            onSent={asks.add}
          />
        </>
      )}
    </div>
  );
};
