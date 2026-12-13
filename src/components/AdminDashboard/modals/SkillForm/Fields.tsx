import React, { useEffect, useMemo, useRef } from "react";
import {
  ICON_GROUPS,
  ICON_OPTIONS,
  getIconGroupsForCategory,
  predictNameFromIcon,
  renderIconByComponent,
} from "@/utils/data/skillIconRegistry.jsx";
import { CustomSelect, type SelectGroup } from "@/components/ui/CustomSelect";
import {
  HIDE_VALUE,
  SHOW_VALUE,
  isSetToShow,
  siteStatus,
} from "@/components/AdminDashboard/tabs/Skills/skillView";
import { categories } from "./constants";
import type { SkillFormState } from "./types";

const SITE_OPTIONS = [
  { show: true, label: "On the site" },
  { show: false, label: "Hidden" },
];

/** "A", "A and B", "A, B and C". */
const listOf = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

interface RegistryGroup {
  group: string;
  options: { value: string; label: string }[];
}

export interface SkillFieldProps {
  form: SkillFormState;
  setForm: React.Dispatch<React.SetStateAction<SkillFormState>>;
  theme: "light" | "dark";
  idp: string;
  groupError: boolean;
  clearGroupError: () => void;
}

/** Name, group, whether the About page shows it, and icon, with a preview. */
export const SkillFields: React.FC<SkillFieldProps> = ({
  form,
  setForm,
  theme,
  idp,
  groupError,
  clearGroupError,
}) => {
  const groupRef = useRef<HTMLDivElement>(null);

  // A missing group: point at it, as the browser does for the name.
  useEffect(() => {
    if (groupError) groupRef.current?.querySelector<HTMLElement>("[role='combobox']")?.focus();
  }, [groupError]);

  // The icon list narrows to the group. An icon from elsewhere (an older
  // skill) shows every group, so the current pick stays visible.
  const scoped: RegistryGroup[] = getIconGroupsForCategory(form.category);
  const inScope = scoped.some((g) => g.options.some((o) => o.value === form.icon));
  const source: RegistryGroup[] = !form.icon || inScope ? scoped : ICON_GROUPS;
  const iconGroups: SelectGroup[] = useMemo(
    () =>
      source.map((g) => ({
        group: g.group,
        options: g.options.map((o) => ({
          value: o.value,
          label: o.label,
          icon: renderIconByComponent(o.value, "sk-icon-sm"),
        })),
      })),
    [source],
  );
  const knownIcon = ICON_OPTIONS.some((o: { value: string }) => o.value === form.icon);
  const preview = renderIconByComponent(form.icon, "sk-icon");
  const setToShow = isSetToShow(form.percentage);
  const keptBy = listOf(siteStatus(form).usedIn);

  return (
    <>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-name`} className="lp-label">
          Name
        </label>
        <input
          id={`${idp}-name`}
          type="text"
          required
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          className="dash-field"
          placeholder="Like TypeScript"
        />
      </div>
      <div className="lp-form-field" ref={groupRef}>
        <span id={`${idp}-group`} className="lp-label">
          Group
        </span>
        <CustomSelect
          value={form.category}
          onChange={(v) => {
            setForm((f) => ({ ...f, category: v }));
            clearGroupError();
          }}
          options={categories.map((c) => ({ value: c, label: c }))}
          theme={theme}
          labelId={`${idp}-group`}
          placeholder="Choose a group"
        />
        {groupError && (
          <p className="lp-field-error" role="alert">
            Choose a group. The About page lists skills by group.
          </p>
        )}
      </div>

      <div className="lp-form-field lp-span">
        <span id={`${idp}-site`} className="lp-label">
          About page
        </span>
        <div className="dash-pills" role="group" aria-labelledby={`${idp}-site`}>
          {SITE_OPTIONS.map((o) => (
            <button
              key={o.label}
              type="button"
              className="dash-pill"
              aria-pressed={setToShow === o.show}
              aria-describedby={keptBy ? `${idp}-site-hint` : undefined}
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  // Only change the stored number when the choice changes,
                  // so the order the site lists skills in stays as it was.
                  percentage:
                    isSetToShow(f.percentage) === o.show
                      ? f.percentage
                      : o.show
                        ? SHOW_VALUE
                        : HIDE_VALUE,
                }))
              }
            >
              {o.label}
            </button>
          ))}
        </div>
        {keptBy && (
          <p id={`${idp}-site-hint`} className="lp-hint">
            {setToShow
              ? `It shows either way: ${keptBy} is built with it.`
              : `It still shows: ${keptBy} is built with it.`}
          </p>
        )}
      </div>

      <div className="lp-form-field">
        <span id={`${idp}-icon`} className="lp-label">
          Icon
        </span>
        <CustomSelect
          value={knownIcon ? form.icon : ""}
          onChange={(v) =>
            setForm((f) => ({
              ...f,
              icon: v,
              // Suggest a name from the icon, but never over one already typed.
              name: f.name.trim() ? f.name : predictNameFromIcon(v),
            }))
          }
          groups={iconGroups}
          theme={theme}
          searchable
          labelId={`${idp}-icon`}
          placeholder={form.category ? `Icons for ${form.category}` : "Choose an icon (optional)"}
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-icon-name`} className="lp-label">
          Or an icon by name
        </label>
        <input
          id={`${idp}-icon-name`}
          type="text"
          value={form.icon}
          onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value.trim() }))}
          className="dash-field mono"
          placeholder="Like SiTypescript"
          aria-describedby={`${idp}-icon-hint`}
        />
        <p id={`${idp}-icon-hint`} className="lp-hint">
          Fa for Font Awesome, Si for Simple Icons.
        </p>
      </div>

      <div className="lp-form-field lp-span">
        <span className="lp-label" id={`${idp}-preview`}>
          {setToShow || keptBy ? "On the About page" : "How it would look on the About page"}
        </span>
        <div className="sk-preview" aria-labelledby={`${idp}-preview`} role="group">
          <span className="sk-preview-name">
            {preview && (
              <span className="ql-icon sk-badge" aria-hidden="true">
                {preview}
              </span>
            )}
            {form.name.trim() || "Skill name"}
          </span>
        </div>
      </div>
    </>
  );
};
