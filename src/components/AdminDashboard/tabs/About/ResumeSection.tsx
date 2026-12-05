import React from "react";
import { FaFileAlt, FaFilePdf } from "react-icons/fa";
import type { AboutForm } from "./useAboutForm";
import { SaveButton } from "./SaveButton";
import ImageUpload from "../../ImageUpload";
import { getCardClass, getHeadingClass } from "./styles";

/** oceaniccoder.dev/cv: redirects to the published CV (staticwebapp.config.json). */
const PUBLISHED_CV = "/cv";

interface Props {
  form: AboutForm;
  setForm: React.Dispatch<React.SetStateAction<AboutForm>>;
  theme: "light" | "dark";
  isReadOnly: boolean;
  saving: string | null;
  saved: string | null;
  onSaveField: (field: keyof AboutForm) => void;
}

export const ResumeSection: React.FC<Props> = ({
  form,
  setForm,
  theme,
  isReadOnly,
  saving,
  saved,
  onSaveField,
}) => (
  <div className={getCardClass(theme)}>
    <div className="flex items-center justify-between mb-4">
      <h3 className={getHeadingClass(theme)}>
        <FaFileAlt className="text-green-400" />
        Resume / CV
      </h3>
      <SaveButton
        field="resumeUrl"
        label="CV"
        saving={saving}
        saved={saved}
        onSave={onSaveField}
        isReadOnly={isReadOnly}
        theme={theme}
      />
    </div>

    {form.resumeUrl && (
      <div
        className={`mb-4 p-4 rounded-xl border ${theme === "dark" ? "bg-gray-800/60 border-gray-700" : "bg-slate-50 border-slate-200"}`}
      >
        <div className="flex items-center gap-3">
          <div className={`p-3 rounded-lg ${theme === "dark" ? "bg-red-500/20" : "bg-red-100"}`}>
            <FaFilePdf className="text-2xl text-red-500" />
          </div>
          <div className="flex-1 min-w-0">
            <p
              className={`text-sm font-medium truncate ${theme === "dark" ? "text-white" : "text-slate-900"}`}
            >
              Current Resume/CV
            </p>
            <a
              href={form.resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-brand-link dark:text-oceanic-400 hover:text-brand-accent-strong dark:hover:text-oceanic-300 truncate block"
            >
              {form.resumeUrl.length > 50
                ? form.resumeUrl.substring(0, 50) + "..."
                : form.resumeUrl}
            </a>
          </div>
          <a
            href={form.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${theme === "dark" ? "bg-oceanic-500/20 text-oceanic-500 hover:bg-oceanic-500/30" : "bg-oceanic-100 text-oceanic-600 hover:bg-oceanic-200"}`}
          >
            View
          </a>
        </div>
      </div>
    )}

    {!isReadOnly && (
      <div className="mb-3">
        <button
          type="button"
          aria-describedby="resume-published-hint"
          onClick={() => setForm({ ...form, resumeUrl: PUBLISHED_CV })}
          className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-oceanic-500 ${theme === "dark" ? "bg-oceanic-500/20 text-oceanic-300 hover:bg-oceanic-500/30" : "bg-oceanic-100 text-oceanic-700 hover:bg-oceanic-200"}`}
        >
          Use my published CV
        </button>
        <p
          id="resume-published-hint"
          className={`text-xs mt-1 ${theme === "dark" ? "text-slate-400" : "text-slate-600"}`}
        >
          Links your site to the CV you publish from the CV tab, which updates itself. Publish it
          there first, then press Save CV.
        </p>
      </div>
    )}
    {/* Always there, so the change is read out when the button sets it. */}
    <p
      role="status"
      className={`text-sm empty:hidden mb-3 ${theme === "dark" ? "text-slate-300" : "text-slate-600"}`}
    >
      {form.resumeUrl === PUBLISHED_CV
        ? "Your site links to your published CV, which updates itself, once you press Save CV. Upload a PDF or paste a link below to use another file instead."
        : ""}
    </p>

    <ImageUpload
      value={form.resumeUrl}
      onChange={(url) => setForm({ ...form, resumeUrl: url })}
      theme={theme}
      allowPdf
      maxSizeMB={10}
    />
    <p className={`text-xs mt-2 ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}>
      Upload a PDF file or paste a link to your resume (Google Drive, Dropbox, etc.)
    </p>
  </div>
);

export default ResumeSection;
