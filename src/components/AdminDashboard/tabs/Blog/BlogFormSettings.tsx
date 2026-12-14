import React from "react";
import { BlogPost } from "@/types";
import { DatePicker } from "@/components/ui/DatePicker";
import { ImageUpload } from "../../ImageUpload";
import { BlogFormToggles } from "./BlogFormToggles";

interface BlogFormSettingsProps {
  formData: Partial<BlogPost>;
  setFormData: (data: Partial<BlogPost>) => void;
  theme: "light" | "dark";
  /** The drawer shows the cover with the details, and the rest under Publishing. */
  part?: "all" | "cover" | "publish";
}

export const BlogFormSettings: React.FC<BlogFormSettingsProps> = ({
  formData,
  setFormData,
  theme,
  part = "all",
}) => (
  <>
    {part !== "publish" && (
      <div className="lp-form-field bl-span">
        <ImageUpload
          value={formData.image || ""}
          onChange={(url) => setFormData({ ...formData, image: url })}
          label="Cover image"
          theme={theme}
        />
      </div>
    )}
    {part !== "cover" && (
      <>
        <div className="lp-form-field">
          <span id="bl-date" className="lp-label">
            Published date
          </span>
          <DatePicker
            value={formData.publishedAt?.split("T")[0] || ""}
            onChange={(v) => setFormData({ ...formData, publishedAt: v })}
            theme={theme}
            labelId="bl-date"
            placeholder="Pick a date"
          />
        </div>
        <BlogFormToggles formData={formData} setFormData={setFormData} theme={theme} />
      </>
    )}
  </>
);
