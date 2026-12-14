import React, { useMemo, useState } from "react";
import {
  LuBookOpen,
  LuChevronRight,
  LuEyeOff,
  LuGraduationCap,
  LuPlus,
  LuSchool,
} from "react-icons/lu";
import type { Education } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import {
  STATUS_LABEL,
  period,
  programmeTitle,
  schoolCount,
  schoolInitials,
  siteOrder,
  statusOf,
  type EduFilter,
} from "./Education/eduView";
import { Kpi, KpiRow, Pills } from "./shared/listKit";
import "./Education/education.css";

const PAGE_SIZE = 12;

const TONE = { ongoing: "info", done: "ok", hidden: "muted" } as const;

interface EducationTabProps {
  theme: "light" | "dark";
  loading: boolean;
  education: Education[];
  /** Kept for callers; deleting is in the programme's drawer now. */
  onDelete?: (id: string) => void;
  onEdit?: (edu: Education) => void;
  onShowForm?: () => void;
  /** Kept for callers; the About page orders by start date, not by hand. */
  onReorder?: (id: string, newOrder: number) => Promise<void>;
  isReadOnly?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The school's logo, or its initials. Decorative: the school is named beside it. */
function Badge({ edu }: { edu: Education }) {
  const [failed, setFailed] = useState(false);
  const logo = edu.universityLogo || edu.logo;
  return (
    <span className="ql-icon eu-badge" aria-hidden="true">
      {logo && !failed ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- load fallback, not a user interaction
        <img src={logo} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="eu-initials">{schoolInitials(edu)}</span>
      )}
    </span>
  );
}

export const EducationTab: React.FC<EducationTabProps> = ({
  loading,
  education,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [filter, setFilter] = useState<EduFilter>("");

  // Read like the About page: school by school, newest first.
  const ordered = useMemo(() => siteOrder(education), [education]);
  const shown = useMemo(
    () => (filter ? ordered.filter((e) => statusOf(e) === filter) : ordered),
    [ordered, filter],
  );
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);

  const count = (s: EduFilter) =>
    s ? education.filter((e) => statusOf(e) === s).length : education.length;
  const schools = schoolCount(education);
  const firstLoad = loading && education.length === 0;
  const canEdit = !isReadOnly && !!onEdit;

  const changeFilter = (f: EduFilter) => {
    setFilter(f);
    setPage(1);
  };

  const rowBody = (e: Education) => {
    const status = statusOf(e);
    const when = period(e);
    return (
      <>
        <span className="cw-who">
          <Badge edu={e} />
          <span className="cw-who-text">
            <span className="cw-name">{programmeTitle(e)}</span>
            <span className="cw-meta">
              <span className="sr-only">, at </span>
              {e.institution.trim()}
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
    <div className="cw lp eu">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Education</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading education…"
              : `${plural(education.length, "programme", "programmes")} at ${plural(schools, "school", "schools")}`}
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
              <LuPlus aria-hidden="true" /> New programme
            </button>
          </div>
        )}
      </header>

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuGraduationCap} label="Programmes">
          {education.length}
        </Kpi>
        <Kpi icon={LuSchool} label="Schools">
          {schools}
        </Kpi>
        <Kpi icon={LuBookOpen} label="In progress">
          {count("ongoing")}
        </Kpi>
        <Kpi icon={LuEyeOff} label="Hidden">
          {count("hidden")}
        </Kpi>
      </KpiRow>

      {education.length > 0 && (
        <Pills
          label="Show programmes"
          pills={[
            { key: "" as EduFilter, label: "All", n: education.length },
            { key: "ongoing" as EduFilter, label: "In progress", n: count("ongoing") },
            { key: "done" as EduFilter, label: "Completed", n: count("done") },
            { key: "hidden" as EduFilter, label: "Hidden", n: count("hidden") },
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
            <LuGraduationCap />
          </span>
          <p className="cw-empty-title">
            {education.length === 0 ? "No programmes yet" : "None in this view"}
          </p>
          {education.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first programme
            </button>
          )}
          {education.length > 0 && (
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
            <div className="cw-cols lp-cols eu-cols" aria-hidden="true">
              <span>Programme</span>
              <span>Period</span>
              <span>Status</span>
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Programmes">
              {pageItems.map((e) => (
                <li key={e.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row eu-row"
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(e)}
                    >
                      {rowBody(e)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row eu-row">{rowBody(e)}</div>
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
            label="Programme pages"
          />
        </>
      )}
    </div>
  );
};

export default EducationTab;
