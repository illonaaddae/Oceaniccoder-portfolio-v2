import React from "react";
import { LuStar } from "react-icons/lu";
import { BlogPost } from "@/types";

interface BlogFormTogglesProps {
  formData: Partial<BlogPost>;
  setFormData: (data: Partial<BlogPost>) => void;
  theme: "light" | "dark";
}

/** Published or draft, and featured: pills, like every other choice in the dashboard. */
export const BlogFormToggles: React.FC<BlogFormTogglesProps> = ({ formData, setFormData }) => (
  <div className="lp-form-field bl-span">
    <span id="bl-status" className="lp-label">
      Status
    </span>
    <div className="bl-toggles">
      <div className="dash-pills" role="group" aria-labelledby="bl-status">
        <button
          type="button"
          className="dash-pill"
          aria-pressed={formData.published !== false}
          onClick={() => setFormData({ ...formData, published: true })}
        >
          Published
        </button>
        <button
          type="button"
          className="dash-pill"
          aria-pressed={formData.published === false}
          onClick={() => setFormData({ ...formData, published: false })}
        >
          Draft
        </button>
      </div>
      <button
        type="button"
        className="dash-pill bl-feature"
        aria-pressed={!!formData.featured}
        onClick={() => setFormData({ ...formData, featured: !formData.featured })}
      >
        <LuStar aria-hidden="true" /> Featured post
      </button>
    </div>
  </div>
);
