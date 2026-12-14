import React from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ImageUpload } from "../../ImageUpload";
import type { FormFieldProps } from "./types";

const YEARS = (() => {
  const current = new Date().getFullYear();
  const years: { value: string; label: string }[] = [];
  for (let y = current; y >= current - 20; y--) years.push({ value: String(y), label: String(y) });
  return years;
})();

/** The cover image and the year. */
export const ImageYearFields: React.FC<FormFieldProps> = ({ form, setForm, theme, idp }) => (
  <>
    <div className="lp-form-field lp-span">
      <ImageUpload
        value={form.image}
        onChange={(url) => setForm({ ...form, image: url })}
        label="Project image"
        theme={theme}
      />
    </div>
    <div className="lp-form-field">
      <span id={`${idp}-year`} className="lp-label">
        Year
      </span>
      <CustomSelect
        value={form.year}
        onChange={(value) => setForm({ ...form, year: value })}
        options={YEARS}
        theme={theme}
        labelId={`${idp}-year`}
        placeholder="Select year"
        searchable
      />
    </div>
  </>
);
