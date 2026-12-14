import React from "react";
import { AutoTextarea } from "../../tabs/shared/AutoTextarea";
import { MonthYear } from "../MonthYearFields";
import { TagListInput } from "../ProjectForm/TagListInput";
import type { JourneyFormState } from "./types";
import { formatPeriod } from "./utils";

export interface JourneyFieldProps {
  form: JourneyFormState;
  updateForm: (updates: Partial<JourneyFormState>) => void;
  theme: "light" | "dark";
  /** Prefix for this drawer's field ids. */
  idp: string;
}

/** The job: title, company, place and dates. */
export function RoleFields({
  form,
  updateForm,
  theme,
  idp,
  startError,
}: JourneyFieldProps & { startError: boolean }) {
  return (
    <>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-title`} className="lp-label">
          Role
        </label>
        <input
          id={`${idp}-title`}
          type="text"
          required
          className="dash-field"
          value={form.role}
          onChange={(e) => updateForm({ role: e.target.value })}
          placeholder="Like Software Engineer"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-company`} className="lp-label">
          Company
        </label>
        <input
          id={`${idp}-company`}
          type="text"
          required
          className="dash-field"
          value={form.company}
          onChange={(e) => updateForm({ company: e.target.value })}
          placeholder="Like AmaliTech"
          aria-describedby={`${idp}-company-hint`}
        />
        <p id={`${idp}-company-hint`} className="lp-hint">
          Spell it the same for every role there.
        </p>
      </div>
      <div className="lp-form-field lp-span">
        <label htmlFor={`${idp}-where`} className="lp-label">
          Where
        </label>
        <input
          id={`${idp}-where`}
          type="text"
          className="dash-field"
          value={form.location}
          onChange={(e) => updateForm({ location: e.target.value })}
          placeholder="Like Accra, Ghana or Remote"
        />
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
          className="dash-pill jr-ongoing"
          aria-pressed={form.isOngoing}
          onClick={() => updateForm({ isOngoing: !form.isOngoing })}
        >
          Still working here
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
    </>
  );
}

/** What the role was about, its achievements, and how the About page shows it. */
export function DetailsFields({
  form,
  updateForm,
  idp,
  achievementInput,
  setAchievementInput,
  addAchievement,
  removeAchievement,
}: JourneyFieldProps & {
  achievementInput: string;
  setAchievementInput: (v: string) => void;
  addAchievement: () => void;
  removeAchievement: (text: string) => void;
}) {
  return (
    <>
      <div className="lp-form-field lp-span">
        <label htmlFor={`${idp}-desc`} className="lp-label">
          What you did
        </label>
        <AutoTextarea
          id={`${idp}-desc`}
          rows={4}
          className="dash-field lp-textarea lp-autogrow"
          value={form.description}
          onChange={(e) => updateForm({ description: e.target.value })}
          aria-describedby={`${idp}-desc-hint`}
        />
        <p id={`${idp}-desc-hint`} className="lp-hint">
          Each sentence gets its own line.
        </p>
      </div>
      <TagListInput
        items={form.achievements}
        inputValue={achievementInput}
        onInputChange={setAchievementInput}
        onAdd={addAchievement}
        onRemove={removeAchievement}
        label="Achievements"
        placeholder="Like Certified AWS Cloud Practitioner"
      />
      <Preview form={form} idp={idp} />
    </>
  );
}

const sentences = (text: string) =>
  text
    .replace(/\s*\n\s*/g, " ")
    .split(/(?<=\.)\s+/)
    .map((l) => l.trim())
    .filter(Boolean);

/** The role as the About page's Career list shows it, opened. */
function Preview({ form, idp }: { form: JourneyFormState; idp: string }) {
  const when = formatPeriod(form).replace(/\s+-\s+/g, " – ");
  const lines = sentences(form.description);
  const meta = [form.company.trim(), form.location.trim()].filter(Boolean).join(" · ");
  return (
    <div className="lp-form-field lp-span">
      <p className="lp-label" id={`${idp}-prev`}>
        On the About page
      </p>
      <div className="eu-prev" role="group" aria-labelledby={`${idp}-prev`}>
        <p className="eu-prev-when mono">
          {when || "Dates not set"}
          {form.isOngoing && <span className="eu-prev-live"> · Now</span>}
        </p>
        <p className="eu-prev-title">{form.role.trim() || "Role"}</p>
        {meta && <p className="eu-prev-extras">{meta}</p>}
        {lines.map((l) => (
          <p key={l} className="eu-prev-desc">
            {l}
          </p>
        ))}
        {form.achievements.length > 0 && (
          <ul className="jr-prev-points" aria-label="Achievements">
            {form.achievements.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
