import React from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { focusAreas, splitField } from "@/redesign/code/about/education";
import { ImageUpload } from "../../ImageUpload";
import { classHonoursOptions, months } from "./constants";
import type { EducationFormState } from "./types";
import { formatPeriod } from "./utils";

export interface EduFieldProps {
  form: EducationFormState;
  updateForm: (updates: Partial<EducationFormState>) => void;
  theme: "light" | "dark";
  /** Prefix for this drawer's field ids. */
  idp: string;
}

const MONTHS = [{ value: "", label: "Not set" }, ...months];
const YEARS = (() => {
  const now = new Date().getFullYear();
  const out: { value: string; label: string }[] = [];
  for (let y = now + 6; y >= now - 40; y--) out.push({ value: String(y), label: String(y) });
  return out;
})();
const HONOURS = classHonoursOptions;

/** Month and year, side by side, each a dropdown. */
function MonthYear({
  label,
  idp,
  part,
  month,
  year,
  onMonth,
  onYear,
  theme,
  error,
}: {
  label: string;
  idp: string;
  part: string;
  month: string;
  year: string;
  onMonth: (v: string) => void;
  onYear: (v: string) => void;
  theme: "light" | "dark";
  error?: string;
}) {
  return (
    <>
      <div className="lp-form-field">
        <span id={`${idp}-${part}-m`} className="lp-label">
          {label} month
        </span>
        <CustomSelect
          value={month}
          onChange={onMonth}
          options={MONTHS}
          theme={theme}
          labelId={`${idp}-${part}-m`}
          placeholder="Month"
        />
      </div>
      <div className="lp-form-field" data-field={`${part}-year`}>
        <span id={`${idp}-${part}-y`} className="lp-label">
          {label} year
        </span>
        <CustomSelect
          value={year}
          onChange={onYear}
          options={YEARS}
          theme={theme}
          searchable
          labelId={`${idp}-${part}-y`}
          placeholder="Year"
        />
        {error && (
          <p className="lp-field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}

/** The degree, its dates, result and focus, with how the About page shows it. */
export function ProgrammeFields({
  form,
  updateForm,
  theme,
  idp,
  startError,
}: EduFieldProps & { startError: boolean }) {
  return (
    <>
      <div className="lp-form-field lp-span">
        <span id={`${idp}-site`} className="lp-label">
          About page
        </span>
        <div className="dash-pills" role="group" aria-labelledby={`${idp}-site`}>
          {[
            { show: true, label: "On the site" },
            { show: false, label: "Hidden" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              className="dash-pill"
              aria-pressed={form.isVisible === o.show}
              onClick={() => updateForm({ isVisible: o.show })}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lp-form-field">
        <label htmlFor={`${idp}-degree`} className="lp-label">
          Degree
        </label>
        <input
          id={`${idp}-degree`}
          type="text"
          required
          className="dash-field"
          value={form.degree}
          onChange={(e) => updateForm({ degree: e.target.value })}
          placeholder="Like Higher National Diploma (HND)"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-field`} className="lp-label">
          Field of study
        </label>
        <input
          id={`${idp}-field`}
          type="text"
          className="dash-field"
          value={form.field}
          onChange={(e) => updateForm({ field: e.target.value })}
          placeholder="Like Computer Science"
          aria-describedby={`${idp}-field-hint`}
        />
        <p id={`${idp}-field-hint`} className="lp-hint">
          Anything after a dash gets its own line, like Applied AI - 180 ECTS.
        </p>
      </div>

      <MonthYear
        label="Start"
        idp={idp}
        part="start"
        month={form.startMonth}
        year={form.startYear}
        onMonth={(v) => updateForm({ startMonth: v })}
        onYear={(v) => updateForm({ startYear: v })}
        theme={theme}
        error={startError ? "Choose the year you started. The page lists the newest first." : ""}
      />
      <div className="lp-form-field lp-span">
        <button
          type="button"
          className="dash-pill eu-ongoing"
          aria-pressed={form.isOngoing}
          onClick={() => updateForm({ isOngoing: !form.isOngoing })}
        >
          Still studying here
        </button>
      </div>
      {!form.isOngoing && (
        <MonthYear
          label="Finish"
          idp={idp}
          part="end"
          month={form.endMonth}
          year={form.endYear}
          onMonth={(v) => updateForm({ endMonth: v })}
          onYear={(v) => updateForm({ endYear: v })}
          theme={theme}
        />
      )}

      <div className="lp-form-field">
        <span id={`${idp}-honours`} className="lp-label">
          Honours
        </span>
        <CustomSelect
          value={form.honours}
          onChange={(v) => updateForm({ honours: v })}
          options={HONOURS}
          theme={theme}
          labelId={`${idp}-honours`}
        />
      </div>
      <div className="lp-form-field">
        <span className="lp-label" id={`${idp}-gpa`}>
          GPA
        </span>
        <div className="eu-gpa" role="group" aria-labelledby={`${idp}-gpa`}>
          <input
            id={`${idp}-gpa-score`}
            type="text"
            inputMode="decimal"
            className="dash-field"
            value={form.gpaScore}
            onChange={(e) => updateForm({ gpaScore: e.target.value })}
            placeholder="4.3"
            aria-label="Score"
          />
          <span className="eu-gpa-of">out of</span>
          <input
            type="text"
            inputMode="decimal"
            className="dash-field"
            value={form.gpaScale}
            onChange={(e) => updateForm({ gpaScale: e.target.value })}
            aria-label="Out of"
          />
        </div>
      </div>

      <div className="lp-form-field lp-span">
        <label htmlFor={`${idp}-desc`} className="lp-label">
          What you study
        </label>
        <textarea
          id={`${idp}-desc`}
          rows={3}
          className="dash-field lp-textarea"
          value={form.description}
          onChange={(e) => updateForm({ description: e.target.value })}
          aria-describedby={`${idp}-desc-hint`}
          placeholder="Specialising in Software Engineering, Cloud Computing and AI."
        />
        <p id={`${idp}-desc-hint`} className="lp-hint">
          Start with &ldquo;Specialising in&rdquo; and list them, and the page shows each as a focus
          area.
        </p>
      </div>

      <Preview form={form} idp={idp} />
    </>
  );
}

/** The programme as the About page's Education list shows it. */
function Preview({ form, idp }: { form: EducationFormState; idp: string }) {
  const day = (y: string, m: string) => (y ? `${y}-${m || "01"}-01` : "");
  const when = formatPeriod(
    day(form.startYear, form.startMonth),
    form.isOngoing ? "" : day(form.endYear, form.endMonth),
    form.isOngoing,
  );
  const { main, extras } = splitField(form.field);
  const focus = focusAreas(form.description);
  const honours =
    form.honours && !["In Progress", "Pending", "N/A"].includes(form.honours)
      ? (HONOURS.find((o) => o.value === form.honours)?.label ?? form.honours)
      : "";
  const score = form.gpaScore.trim();

  return (
    <div className="lp-form-field lp-span">
      <p className="lp-label" id={`${idp}-prev`}>
        {form.isVisible ? "On the About page" : "Hidden from the About page"}
      </p>
      <div className="eu-prev" role="group" aria-labelledby={`${idp}-prev`}>
        <p className="eu-prev-when mono">
          {when || "Dates not set"}
          {form.isOngoing && <span className="eu-prev-live"> · In progress</span>}
        </p>
        <p className="eu-prev-title">
          {form.degree.trim() || "Degree"}
          {main && <span className="eu-prev-field"> in {main}</span>}
        </p>
        {extras.length > 0 && <p className="eu-prev-extras">{extras.join(" · ")}</p>}
        {focus.length > 1 ? (
          <ul className="eu-prev-focus" aria-label="Focus areas">
            {focus.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : (
          form.description.trim() && <p className="eu-prev-desc">{form.description.trim()}</p>
        )}
        {(score || honours) && (
          <p className="eu-prev-result">
            {score && (
              <span>
                GPA <strong className="mono">{score}</strong> out of {form.gpaScale || "5.0"}
              </span>
            )}
            {honours && <span>{honours}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

/** The school: its name, place, logo and initials. */
export function SchoolFields({ form, updateForm, theme, idp }: EduFieldProps) {
  return (
    <>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-institution`} className="lp-label">
          School
        </label>
        <input
          id={`${idp}-institution`}
          type="text"
          required
          className="dash-field"
          value={form.institution}
          onChange={(e) => updateForm({ institution: e.target.value })}
          placeholder="Like Accra Technical University"
          aria-describedby={`${idp}-institution-hint`}
        />
        <p id={`${idp}-institution-hint`} className="lp-hint">
          Spell it the same for every programme there.
        </p>
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-place`} className="lp-label">
          Where it is
        </label>
        <input
          id={`${idp}-place`}
          type="text"
          className="dash-field"
          value={form.location}
          onChange={(e) => updateForm({ location: e.target.value })}
          placeholder="Like Accra, Ghana"
        />
      </div>
      <div className="lp-form-field lp-span">
        <ImageUpload
          value={form.universityLogo}
          onChange={(url) => updateForm({ universityLogo: url })}
          label="School logo"
          theme={theme}
          maxSizeMB={2}
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-initials`} className="lp-label">
          Initials
        </label>
        <input
          id={`${idp}-initials`}
          type="text"
          maxLength={4}
          className="dash-field"
          value={form.initials}
          onChange={(e) => updateForm({ initials: e.target.value })}
          placeholder="ATU"
        />
      </div>
    </>
  );
}
