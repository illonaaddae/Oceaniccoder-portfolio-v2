import React from "react";
import { AutoTextarea } from "../../tabs/shared/AutoTextarea";
import type { FormFieldProps, ProjectFormData } from "./types";

interface CaseStudyInfoFieldsProps extends FormFieldProps {
  onGenerateSlug: () => void;
}

type StoryKey = "challenge" | "solution" | "results" | "lessonsLearned";
const STORY: { key: StoryKey; label: string; placeholder: string }[] = [
  {
    key: "challenge",
    label: "The challenge",
    placeholder: "What problem this solved, and why it was worth solving.",
  },
  {
    key: "solution",
    label: "The solution",
    placeholder: "How you approached it, and the decisions you made along the way.",
  },
  {
    key: "results",
    label: "Results",
    placeholder: "What it achieved. Numbers where you have them.",
  },
  {
    key: "lessonsLearned",
    label: "Lessons learned",
    placeholder: "What you'd keep, and what you'd do differently.",
  },
];

/** The case study: its address, the facts, then the story in four parts. */
export const CaseStudyInfoFields: React.FC<CaseStudyInfoFieldsProps> = ({
  form,
  setForm,
  idp,
  onGenerateSlug,
}) => {
  const set = (key: keyof ProjectFormData) => (e: React.ChangeEvent<{ value: string }>) =>
    setForm({ ...form, [key]: e.target.value });
  return (
    <>
      <div className="lp-form-field">
        <span className="lp-label-row">
          <label htmlFor={`${idp}-slug`} className="lp-label">
            URL slug
          </label>
          {form.title.trim() && (
            <button type="button" className="lp-link-btn" onClick={onGenerateSlug}>
              Make from title
            </button>
          )}
        </span>
        <input
          id={`${idp}-slug`}
          type="text"
          value={form.slug}
          onChange={set("slug")}
          className="dash-field"
          placeholder="my-project"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-timeline`} className="lp-label">
          Timeline
        </label>
        <input
          id={`${idp}-timeline`}
          type="text"
          value={form.timeline}
          onChange={set("timeline")}
          className="dash-field"
          placeholder="3 months"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-role`} className="lp-label">
          Your role
        </label>
        {/* Roles run long ("Sole engineer: requirements, architecture…"): it wraps. */}
        <AutoTextarea
          id={`${idp}-role`}
          singleLine
          value={form.role}
          onChange={set("role")}
          className="dash-field"
          placeholder="Lead developer"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-team`} className="lp-label">
          Team size
        </label>
        <AutoTextarea
          id={`${idp}-team`}
          singleLine
          value={form.teamSize}
          onChange={set("teamSize")}
          className="dash-field"
          placeholder="Solo, or 3 developers"
        />
      </div>
      {/* The story: each part a titled block with what belongs in it, and the
          writing in a roomy box that grows with it. */}
      {STORY.map(({ key, label, placeholder }) => (
        <div key={key} className="lp-form-field lp-span lp-story">
          <label htmlFor={`${idp}-${key}`} className="lp-story-title">
            {label}
          </label>
          <p id={`${idp}-${key}-hint`} className="lp-hint">
            {placeholder}
          </p>
          <AutoTextarea
            id={`${idp}-${key}`}
            rows={4}
            value={form[key]}
            onChange={set(key)}
            className="dash-field lp-textarea lp-prose"
            aria-describedby={`${idp}-${key}-hint`}
          />
        </div>
      ))}
    </>
  );
};
