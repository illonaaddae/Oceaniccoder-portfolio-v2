import React from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { AutoTextarea } from "../../tabs/shared/AutoTextarea";
import { CATEGORY_OPTIONS } from "./constants";
import type { FormFieldProps } from "./types";

/** Title, category and the two descriptions. */
export const BasicInfoFields: React.FC<FormFieldProps> = ({ form, setForm, theme, idp }) => (
  <>
    {/* Full width: titles run long, and a wrapped title beside the one-line
        category box made the pair look misaligned. */}
    <div className="lp-form-field lp-span">
      <label htmlFor={`${idp}-title`} className="lp-label">
        Title
      </label>
      <AutoTextarea
        id={`${idp}-title`}
        singleLine
        required
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        className="dash-field"
        placeholder="Project name"
      />
    </div>
    <div className="lp-form-field">
      <span id={`${idp}-category`} className="lp-label">
        Category
      </span>
      <CustomSelect
        value={form.category}
        onChange={(value) => setForm({ ...form, category: value })}
        options={CATEGORY_OPTIONS}
        theme={theme}
        labelId={`${idp}-category`}
        placeholder="Select category"
      />
    </div>
    <div className="lp-form-field lp-span">
      <label htmlFor={`${idp}-desc`} className="lp-label">
        Short description
      </label>
      <AutoTextarea
        id={`${idp}-desc`}
        required
        rows={2}
        value={form.description}
        onChange={(e) => setForm({ ...form, description: e.target.value })}
        className="dash-field lp-textarea"
        placeholder="One or two lines for the project card"
      />
    </div>
    <div className="lp-form-field lp-span">
      <label htmlFor={`${idp}-long`} className="lp-label">
        Full description
      </label>
      <AutoTextarea
        id={`${idp}-long`}
        rows={3}
        value={form.longDescription}
        onChange={(e) => setForm({ ...form, longDescription: e.target.value })}
        className="dash-field lp-textarea"
        placeholder="What it is, what it does, who it's for"
      />
    </div>
  </>
);
