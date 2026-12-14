import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  LuBriefcase,
  LuChevronRight,
  LuFilePen,
  LuFolderKanban,
  LuPlus,
  LuStar,
} from "react-icons/lu";
import type { Project } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import {
  FILTERS,
  FILTER_LABELS,
  compareProjects,
  inFilter,
  isClient,
  isDraft,
  matchesSearch,
  statusLabel,
  statusTone,
  type ProjectFilter,
  type SortKey,
} from "./Projects/projectView";
import {
  Kpi,
  KpiRow,
  Pills,
  SearchBox,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Projects/projects.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "title", label: "Project", asc: "A to Z", desc: "Z to A" },
  { key: "kind", label: "Type", asc: "client first", desc: "personal first" },
  { key: "status", label: "Status", asc: "completed first", desc: "drafts first" },
  { key: "year", label: "Year", num: true, asc: "oldest first", desc: "newest first" },
];

type Props = {
  theme: "light" | "dark";
  loading: boolean;
  /** Every project (the name is older than this tab's own search). */
  filteredProjects: Project[];
  /** Kept for callers; deleting is in the project's drawer now. */
  onDelete?: (id: string) => Promise<void> | void;
  onEdit?: (p: Project) => void;
  onShowForm?: () => void;
  isReadOnly?: boolean;
};

/** The cover, or a quiet icon when a project has none. Decorative: the title is beside it. */
function Thumb({ project }: { project: Project }) {
  const [failed, setFailed] = useState(false);
  if (!project.image || failed) {
    return (
      <span className="ql-icon pj-thumb" aria-hidden="true">
        <LuFolderKanban />
      </span>
    );
  }
  return (
    <img
      className="pj-thumb"
      src={project.image}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export const ProjectsTab: React.FC<Props> = ({
  theme,
  loading,
  filteredProjects: projects,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [search, setSearch] = useState("");

  const searched = useMemo(
    () => projects.filter((p) => matchesSearch(p, search)),
    [projects, search],
  );
  const filtered = useMemo(() => searched.filter((p) => inFilter(p, filter)), [searched, filter]);

  // Pagination is read below; the sort hook resets it through this ref.
  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareProjects,
    initial: { key: "year", dir: "desc" },
    startsAsc: ["title", "kind", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: ProjectFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const client = projects.filter(isClient).length;
  const featured = projects.filter((p) => p.featured).length;
  const drafts = projects.filter(isDraft).length;
  const count = (f: ProjectFilter) => searched.filter((p) => inFilter(p, f)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && projects.length === 0;
  const canEdit = !isReadOnly && !!onEdit;

  const rowBody = (p: Project) => {
    const tech = p.technologies ?? [];
    return (
      <>
        <span className="cw-who">
          <Thumb project={p} />
          <span className="cw-who-text">
            <span className="cw-name pjl-title">
              {p.title}
              {p.featured && (
                <span className="pj-star">
                  <LuStar aria-hidden="true" />
                  <span className="sr-only">, featured</span>
                </span>
              )}
            </span>
            <span className="cw-meta">
              {/* Phones have no Type or Year columns: they lead this line. */}
              <span className="lp-phone">
                <span className="sr-only">, </span>
                {[isClient(p) ? "Client" : "Personal", p.year].filter(Boolean).join(" · ")}
              </span>
              {tech.length > 0 && (
                <span className="pj-tech">
                  <span className="sr-only">, built with </span>
                  {tech.slice(0, 4).join(", ")}
                  {tech.length > 4 && ` +${tech.length - 4}`}
                </span>
              )}
            </span>
          </span>
        </span>
        <span className="cw-cell pj-kind">
          <span className="sr-only">, </span>
          {isClient(p) ? "Client" : "Personal"}
        </span>
        <span className="cw-status" data-tone={statusTone(p.status)}>
          <span className="sr-only">, status </span>
          {statusLabel(p.status)}
        </span>
        <span className="cw-cell cw-date lp-date">
          <span className="sr-only">, year </span>
          {p.year || "—"}
        </span>
      </>
    );
  };

  return (
    <div className="cw lp pj">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Projects</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading projects…"
              : `${client} client, ${projects.length - client} personal`}
          </p>
        </div>
        {!isReadOnly && onShowForm && (
          <div className="cw-head-actions">
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> New project
            </button>
          </div>
        )}
      </header>

      {/* Two regions: a search re-reads only the count, not the sort. */}
      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuFolderKanban} label="Projects">
          {projects.length}
        </Kpi>
        <Kpi icon={LuBriefcase} label="Client">
          {client}
        </Kpi>
        <Kpi icon={LuStar} label="Featured">
          {featured}
        </Kpi>
        <Kpi icon={LuFilePen} label="Drafts" tone={drafts ? "warn" : undefined}>
          {drafts}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show projects"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search projects"
          value={search}
          onChange={changeSearch}
          placeholder="Title, category, technology or year"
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
            <LuFolderKanban />
          </span>
          <p className="cw-empty-title">
            {projects.length === 0
              ? "No projects yet"
              : search
                ? "No projects match your search"
                : `No ${FILTER_LABELS[filter].toLowerCase()} projects`}
          </p>
          {projects.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first project
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols pj-cols" role="group" aria-label="Sort projects">
              {sorting.head("title")}
              {sorting.head("kind")}
              {sorting.head("status")}
              {sorting.head("year")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Projects">
              {pageItems.map((p) => (
                <li key={p.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row pj-row"
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(p)}
                    >
                      {rowBody(p)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    // The public dashboard only reads. Case-study links follow the
                    // site's own rules (client, published, slug), so none here.
                    <div className="cw-row lp-row pj-row">{rowBody(p)}</div>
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
    </div>
  );
};
