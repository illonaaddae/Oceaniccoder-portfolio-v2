import React, { useMemo, useState } from "react";
import {
  LuBriefcase,
  LuBuilding2,
  LuChevronRight,
  LuHistory,
  LuPlus,
  LuRoute,
} from "react-icons/lu";
import type { Journey } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import {
  STATUS_LABEL,
  companyCount,
  companyInitials,
  periodLabel,
  siteOrder,
  statusOf,
  type RoleFilter,
} from "./Journey/journeyView";
import { Kpi, KpiRow, Pills } from "./shared/listKit";
import "./Journey/journey.css";

const PAGE_SIZE = 12;

const TONE = { current: "info", past: "muted" } as const;

interface JourneyTabProps {
  theme: "light" | "dark";
  loading: boolean;
  journey: Journey[];
  /** Kept for callers; deleting is in the role's drawer now. */
  onDelete?: (id: string) => void;
  onEdit?: (item: Journey) => void;
  onShowForm?: () => void;
  isReadOnly?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const JourneyTab: React.FC<JourneyTabProps> = ({
  loading,
  journey,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [filter, setFilter] = useState<RoleFilter>("");

  // Read like the About page: company by company, newest first.
  const ordered = useMemo(() => siteOrder(journey), [journey]);
  const shown = useMemo(
    () => (filter ? ordered.filter((j) => statusOf(j) === filter) : ordered),
    [ordered, filter],
  );
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);

  const count = (s: RoleFilter) =>
    s ? journey.filter((j) => statusOf(j) === s).length : journey.length;
  const companies = companyCount(journey);
  const firstLoad = loading && journey.length === 0;
  const canEdit = !isReadOnly && !!onEdit;

  const changeFilter = (f: RoleFilter) => {
    setFilter(f);
    setPage(1);
  };

  const rowBody = (j: Journey) => {
    const status = statusOf(j);
    const when = periodLabel(j);
    const where = [j.company.trim(), j.location?.trim()].filter(Boolean).join(" · ");
    return (
      <>
        <span className="cw-who">
          <span className="ql-icon jr-badge" aria-hidden="true">
            {companyInitials(j)}
          </span>
          <span className="cw-who-text">
            <span className="cw-name">{j.role}</span>
            <span className="cw-meta">
              <span className="sr-only">, at </span>
              {where}
              {when && (
                <span className="lp-phone">
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                  {when}
                </span>
              )}
            </span>
          </span>
        </span>
        <span className="cw-cell cw-date lp-date">
          <span className="sr-only">, </span>
          {when || "—"}
        </span>
        <span className="cw-status" data-tone={TONE[status]}>
          <span className="sr-only">, </span>
          {STATUS_LABEL[status]}
        </span>
      </>
    );
  };

  return (
    <div className="cw lp jr">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Journey</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading roles…"
              : `${plural(journey.length, "role", "roles")} at ${plural(companies, "company", "companies")}`}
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
              <LuPlus aria-hidden="true" /> New role
            </button>
          </div>
        )}
      </header>

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuRoute} label="Roles">
          {journey.length}
        </Kpi>
        <Kpi icon={LuBuilding2} label="Companies">
          {companies}
        </Kpi>
        <Kpi icon={LuBriefcase} label="Current">
          {count("current")}
        </Kpi>
        <Kpi icon={LuHistory} label="Past">
          {count("past")}
        </Kpi>
      </KpiRow>

      {journey.length > 0 && (
        <Pills
          label="Show roles"
          pills={[
            { key: "" as RoleFilter, label: "All", n: journey.length },
            { key: "current" as RoleFilter, label: "Current", n: count("current") },
            { key: "past" as RoleFilter, label: "Past", n: count("past") },
          ]}
          value={filter}
          onChange={changeFilter}
        />
      )}

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuRoute />
          </span>
          <p className="cw-empty-title">
            {journey.length === 0 ? "No roles yet" : "None in this view"}
          </p>
          {journey.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first role
            </button>
          )}
          {journey.length > 0 && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              onClick={() => changeFilter("")}
            >
              Show all
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols jr-cols" aria-hidden="true">
              <span>Role</span>
              <span>Period</span>
              <span>Status</span>
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Roles">
              {pageItems.map((j) => (
                <li key={j.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row jr-row"
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(j)}
                    >
                      {rowBody(j)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row jr-row">{rowBody(j)}</div>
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
            label="Role pages"
          />
        </>
      )}
    </div>
  );
};

export default JourneyTab;
