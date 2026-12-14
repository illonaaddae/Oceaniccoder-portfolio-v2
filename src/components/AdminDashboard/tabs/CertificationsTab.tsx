import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  LuAward,
  LuCalendarCheck,
  LuChevronRight,
  LuLayers,
  LuPlus,
  LuSparkles,
} from "react-icons/lu";
import type { Certification } from "@/types";
import PlatformLogo from "@/components/PlatformLogo";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import {
  ALL,
  certYear,
  compareCerts,
  earnedLabel,
  matchesSearch,
  typesInUse,
  type SortKey,
} from "./Certifications/certView";
import {
  Kpi,
  KpiRow,
  Pills,
  SearchBox,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Certifications/certifications.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "title", label: "Certificate", asc: "A to Z", desc: "Z to A" },
  { key: "earned", label: "Earned", num: true, asc: "oldest first", desc: "newest first" },
];

interface CertificationsTabProps {
  theme: "light" | "dark";
  loading: boolean;
  /** Every certification (the name is older than this tab's own search). */
  filteredCertifications: Certification[];
  /** Kept for callers; deleting is in the certification's drawer now. */
  onDelete?: (certId: string) => Promise<void> | void;
  onEdit?: (cert: Certification) => void;
  onShowForm?: () => void;
  isReadOnly?: boolean;
}

/** The platform's logo, or a quiet award icon. Decorative: the platform is named beside it. */
function Badge({ cert }: { cert: Certification }) {
  return (
    <span className="ql-icon cr-badge" aria-hidden="true">
      {cert.platform ? (
        <PlatformLogo
          platformName={cert.platform}
          iconUrl={cert.platformIconUrl || undefined}
          className="cr-logo"
        />
      ) : (
        <LuAward />
      )}
    </span>
  );
}

export const CertificationsTab: React.FC<CertificationsTabProps> = ({
  theme,
  loading,
  filteredCertifications: certs,
  onEdit,
  onShowForm,
  isReadOnly = false,
}) => {
  const [type, setType] = useState<string>(ALL);
  const [platform, setPlatform] = useState<string>(ALL);
  const [year, setYear] = useState<string>(ALL);
  const [search, setSearch] = useState("");

  const types = useMemo(() => typesInUse(certs), [certs]);
  const platforms = useMemo(
    () => [...new Set(certs.map((c) => c.platform).filter(Boolean))].sort(),
    [certs],
  );
  const years = useMemo(
    () =>
      [...new Set(certs.map((c) => certYear(c.date)).filter(Boolean))].sort(
        (a, b) => Number(b) - Number(a),
      ),
    [certs],
  );

  // Everything but the type, so the type pills count what the other filters leave.
  const searched = useMemo(
    () =>
      certs.filter(
        (c) =>
          matchesSearch(c, search) &&
          (!platform || c.platform === platform) &&
          (!year || certYear(c.date) === year),
      ),
    [certs, search, platform, year],
  );
  const filtered = useMemo(
    () => searched.filter((c) => !type || c.certificationType === type),
    [searched, type],
  );

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareCerts,
    initial: { key: "earned", dir: "desc" },
    startsAsc: ["title"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  const clearFilters = () => {
    setType(ALL);
    setPlatform(ALL);
    setYear(ALL);
    setSearch("");
    setPage(1);
  };

  const thisYear = String(new Date().getFullYear());
  const earnedThisYear = certs.filter((c) => certYear(c.date) === thisYear).length;
  const skills = new Set(certs.flatMap((c) => c.skills ?? []).map((s) => s.toLowerCase())).size;
  const narrowed = !!(type || platform || year || search.trim());
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && certs.length === 0;
  const canEdit = !isReadOnly && !!onEdit;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const rowBody = (c: Certification) => {
    const earned = earnedLabel(c.date);
    const same = (c.platform || "").trim().toLowerCase() === (c.issuer || "").trim().toLowerCase();
    const source = [c.issuer?.trim(), same ? "" : c.platform?.trim()].filter(Boolean).join(" · ");
    return (
      <>
        <span className="cw-who">
          <Badge cert={c} />
          <span className="cw-who-text">
            <span className="cw-name cr-title">{c.title}</span>
            <span className="cw-meta">
              {source && (
                <>
                  <span className="sr-only">, from </span>
                  {source}
                </>
              )}
              {/* Phones have no Earned column: the date ends this line. */}
              {earned && (
                <span className="lp-phone">
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, earned </span>
                  {earned}
                </span>
              )}
            </span>
          </span>
        </span>
        <span className="cw-cell cr-type">
          {c.certificationType && (
            <>
              <span className="sr-only">, </span>
              {c.certificationType}
            </>
          )}
        </span>
        <span className="cw-cell cw-date lp-date">
          <span className="sr-only">, earned </span>
          {earned || "—"}
        </span>
      </>
    );
  };

  return (
    <div className="cw lp cr">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Certifications</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading certifications…"
              : `${plural(certs.length, "certificate", "certificates")} from ${plural(platforms.length, "platform", "platforms")}`}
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
              <LuPlus aria-hidden="true" /> New certification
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
        <Kpi icon={LuAward} label="Certificates">
          {certs.length}
        </Kpi>
        <Kpi icon={LuLayers} label="Platforms">
          {platforms.length}
        </Kpi>
        <Kpi icon={LuCalendarCheck} label={`Earned in ${thisYear}`}>
          {earnedThisYear}
        </Kpi>
        <Kpi icon={LuSparkles} label="Skills covered">
          {skills}
        </Kpi>
      </KpiRow>

      {types.length > 1 && (
        <Pills
          label="Show certificates"
          pills={[
            { key: ALL, label: "All", n: searched.length },
            ...types.map((t) => ({
              key: t,
              label: t,
              n: searched.filter((c) => c.certificationType === t).length,
            })),
          ]}
          value={type}
          onChange={change(setType)}
        />
      )}

      <div className="lp-tools">
        <SearchBox
          label="Search certifications"
          value={search}
          onChange={change(setSearch)}
          placeholder="Title, issuer, skill or credential"
        />
        <div className="lp-filter">
          <CustomSelect
            value={platform}
            onChange={change(setPlatform)}
            options={[
              { value: ALL, label: "All platforms" },
              ...platforms.map((p) => ({ value: p, label: p })),
            ]}
            theme={theme}
            ariaLabel="Platform"
          />
        </div>
        <div className="lp-filter">
          <CustomSelect
            value={year}
            onChange={change(setYear)}
            options={[
              { value: ALL, label: "All years" },
              ...years.map((y) => ({ value: y, label: y })),
            ]}
            theme={theme}
            ariaLabel="Year"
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
            <LuAward />
          </span>
          <p className="cw-empty-title">
            {certs.length === 0 ? "No certifications yet" : "No certifications match"}
          </p>
          {certs.length === 0 && !isReadOnly && onShowForm && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first certificate
            </button>
          )}
          {certs.length > 0 && narrowed && (
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols cr-cols" role="group" aria-label="Sort certifications">
              {sorting.head("title")}
              <span>Type</span>
              {sorting.head("earned")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Certifications">
              {pageItems.map((c) => (
                <li key={c.$id}>
                  {canEdit ? (
                    <button
                      type="button"
                      className="cw-row lp-row cr-row"
                      aria-haspopup="dialog"
                      onClick={() => onEdit?.(c)}
                    >
                      {rowBody(c)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="cw-row lp-row cr-row">{rowBody(c)}</div>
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
