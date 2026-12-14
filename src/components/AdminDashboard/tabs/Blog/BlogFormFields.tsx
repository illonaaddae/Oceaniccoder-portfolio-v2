import React, { useEffect, useMemo, useRef } from "react";
import { BlogPost } from "@/types";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { CATEGORIES } from "./constants";
import { estimateReadTime } from "./readTime";

interface BlogFormFieldsProps {
  formData: Partial<BlogPost>;
  setFormData: (data: Partial<BlogPost>) => void;
  theme: "light" | "dark";
}

export const BlogFormFields: React.FC<BlogFormFieldsProps> = ({ formData, setFormData, theme }) => {
  const estimate = useMemo(() => estimateReadTime(formData.content || ""), [formData.content]);

  // Whether the value in the field was typed by hand. Once it was, the
  // estimate stops writing to it and only offers itself as a button — an
  // estimate that silently overrules a deliberate choice is worse than none.
  const manual = useRef(false);
  const lastAuto = useRef("");

  useEffect(() => {
    const current = formData.readTime || "";
    if (current && current !== lastAuto.current) manual.current = true;
    if (manual.current || !estimate.label || current === estimate.label) return;
    lastAuto.current = estimate.label;
    setFormData({ ...formData, readTime: estimate.label });
    // setFormData is rebuilt every render by the parent; depending on it here
    // would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimate.label, formData.readTime]);

  return (
    <>
      <div className="lp-form-field bl-span">
        <label htmlFor="bl-title" className="lp-label">
          Title
        </label>
        <input
          id="bl-title"
          type="text"
          required
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          className="dash-field"
          placeholder="Enter post title"
        />
      </div>
      <div className="lp-form-field bl-span">
        <label htmlFor="bl-slug" className="lp-label">
          Slug (URL path)
        </label>
        <input
          id="bl-slug"
          type="text"
          value={formData.slug}
          onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
          className="dash-field"
          placeholder="auto-generated-from-title"
          aria-describedby="bl-slug-hint"
        />
        <p id="bl-slug-hint" className="cw-meta">
          Left empty, it is made from the title.
        </p>
      </div>
      <div className="lp-form-field">
        <span id="bl-category" className="lp-label">
          Category
        </span>
        <CustomSelect
          value={formData.category ?? ""}
          onChange={(value) => setFormData({ ...formData, category: value })}
          options={CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
          theme={theme}
          placeholder="Select category"
          labelId="bl-category"
          searchable
        />
      </div>
      <div className="lp-form-field">
        <span className="bl-label-row">
          <label htmlFor="bl-read" className="lp-label">
            Read time
          </label>
          {estimate.label && estimate.label !== formData.readTime && (
            <button
              type="button"
              className="bl-link-btn"
              onClick={() => setFormData({ ...formData, readTime: estimate.label })}
              title={`Estimated from ${estimate.words} words`}
            >
              Use {estimate.label}
            </button>
          )}
        </span>
        <input
          id="bl-read"
          type="text"
          value={formData.readTime}
          onChange={(e) => setFormData({ ...formData, readTime: e.target.value })}
          className="dash-field"
          placeholder={estimate.label || "5 min read"}
          aria-describedby="bl-read-hint"
        />
        {/* Filled from the body as you write, but only while you have not
          typed your own value — an estimate that overwrites a deliberate
          choice is worse than no estimate. */}
        <p id="bl-read-hint" className="cw-meta">
          {estimate.words > 0
            ? `${estimate.words.toLocaleString()} words · estimated ${estimate.label}`
            : "Fills itself in as you write."}
        </p>
      </div>
      <div className="lp-form-field bl-span">
        <label htmlFor="blt-excerpt" className="lp-label">
          Excerpt
        </label>
        <textarea
          id="blt-excerpt"
          required
          value={formData.excerpt}
          onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })}
          rows={2}
          className="dash-field bl-textarea"
          placeholder="A brief summary of the post..."
        />
      </div>
    </>
  );
};
