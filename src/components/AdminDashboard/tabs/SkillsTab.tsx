import React, { useCallback, useMemo, useRef, useState } from "react";
import { LuChevronRight, LuCode, LuLayoutGrid, LuPlus, LuEye, LuEyeOff } from "react-icons/lu";
import type { Skill } from "@/types";
import { renderIconByComponent } from "@/utils/data/skillIconRegistry.jsx";
import { Pagination } from "@/components/common/Pagination";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { usePagination } from "@/hooks/usePagination";
import {
  ALL,
  compareSkills,
  groupOf,
  matchesSearch,
  orderGroups,
  siteOrder,
  siteStatus,
  type SortKey,
} from "./Skills/skillView";
import {
  Kpi,
  KpiRow,
  Pills,
  SearchBox,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Skills/skills.css";

const PAGE_SIZE = 15;

type SiteFilter = "" | "shown" | "hidden";
const SITE_FILTERS: { value: SiteFilter; label: string }[] = [
  { value: "", label: "On the site or hidden" },
  { value: "shown", label: "On the site" },
  { value: "hidden", label: "Hidden" },
];

const COLS: SortCol<SortKey>[] = [
  { key: "name", label: "Skill", asc: "A to Z", desc: "Z to A" },
  { key: "status", label: "On the site", asc: "shown first", desc: "hidden first" },
];

interface SkillsTabProps {
  theme: "light" | "dark";
  loading: boolean;
  /** Every skill (the name is older than this tab's own search). */
  filteredSkills: Skill[];
  /** Kept for callers; deleting is in the skill's drawer now. */
  onDelete?: (skillId: string, name?: string) => void;
  onEdit?: (skill: Skill) => void;
  onShowForm?: () => void;
  isReadOnly?: boolean;
}

/** The skill's icon, or a quiet code icon. Decorative: the name is beside it. */
function Badge({ skill }: { skill: Skill }) {
  return (
    <span className="ql-icon sk-badge" aria-hidden="true">
      {renderIconByComponent(skill.icon ?? "", "sk-icon") ?? <LuCode />}
    </span>
  );
}

export const SkillsTab: React.FC<SkillsTabProps> = ({
  theme,
  loading,
  filteredSkills: skills,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [group, setGroup] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const [onSite, setOnSite] = useState<SiteFilter>("");

  // Until a column is sorted, the list reads like the About page.
  const ordered = useMemo(() => siteOrder(skills), [skills]);
  const groups = useMemo(() => orderGroups([...new Set(skills.map(groupOf))]), [skills]);
  const searched = useMemo(
    () =>
      ordered.filter(
        (s) =>
          matchesSearch(s, search) && (!onSite || siteStatus(s).shown === (onSite === "shown")),
      ),
    [ordered, search, onSite],
  );
  const filtered = useMemo(
    () => searched.filter((s) => !group || groupOf(s) === group),
    [searched, group],
  );

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareSkills,
    initial: { key: "status", dir: "asc" },
    startsAsc: ["name", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeGroup = (g: string) => {
    setGroup(g);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };
  const changeOnSite = (v: string) => {
    setOnSite(v as SiteFilter);
    setPage(1);
  };
  const clearFilters = () => {
    setGroup(ALL);
    setSearch("");
    setOnSite("");
    setPage(1);
  };

  const shownOnSite = skills.filter((s) => siteStatus(s).shown).length;
  const narrowed = !!(group || search.trim() || onSite);
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && skills.length === 0;
  const canEdit = !isReadOnly && !!onEdit;

  const rowBody = (s: Skill) => (
    <>
      <span className="cw-who">
        <Badge skill={s} />
        <span className="cw-who-text">
          <span className="cw-name">{s.name}</span>
          {/* The group repeats the pill when one is picked: only say it on All. */}
          {!group && (
            <span className="cw-meta">
              <span className="sr-only">, in </span>
              {groupOf(s)}
            </span>
          )}
        </span>
      </span>
      {siteStatus(s).shown ? (
        <span className="cw-status" data-tone="ok">
          <span className="sr-only">, </span>On the site
        </span>
      ) : (
        <span className="cw-status" data-tone="muted">
          <span className="sr-only">, </span>Hidden
        </span>
      )}
    </>
  );

  return (
    <div className="cw lp sk">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Skills</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading skills…"
              : `${skills.length} ${skills.length === 1 ? "skill" : "skills"} in ${groups.length} ${groups.length === 1 ? "group" : "groups"}`}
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
              <LuPlus aria-hidden="true" /> New skill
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
        <Kpi icon={LuCode} label="Skills">
          {skills.length}
        </Kpi>
        <Kpi icon={LuLayoutGrid} label="Groups">
          {groups.length}
        </Kpi>
        <Kpi icon={LuEye} label="On the site">
          {shownOnSite}
        </Kpi>
        <Kpi icon={LuEyeOff} label="Hidden">
          {skills.length - shownOnSite}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show skills"
        pills={[
          { key: ALL, label: "All", n: searched.length },
          ...groups.map((g) => ({
            key: g,
            label: g,
            n: searched.filter((s) => groupOf(s) === g).length,
          })),
        ]}
        value={group}
        onChange={changeGroup}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search skills"
          value={search}
          onChange={changeSearch}
          placeholder="Skill or group"
        />
        <div className="lp-filter">
          <CustomSelect
            value={onSite}
            onChange={changeOnSite}
            options={SITE_FILTERS}
            theme={theme}
            ariaLabel="Visibility"
          />
        </div>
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
            <LuCode />
          </span>
          <p className="cw-empty-title">
            {skills.length === 0 ? "No skills yet" : "No skills match these filters"}
          </p>
          {skills.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first skill
            </button>
          )}
          {skills.length > 0 && narrowed && (
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols sk-cols" role="group" aria-label="Sort skills">
              {sorting.head("name")}
              {sorting.head("status")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Skills">
              {pageItems.map((s) => (
                <li key={s.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row sk-row"
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(s)}
                    >
                      {rowBody(s)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row sk-row">{rowBody(s)}</div>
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
