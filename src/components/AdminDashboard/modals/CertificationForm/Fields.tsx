import React from "react";
import PlatformLogo from "@/components/PlatformLogo";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ImageUpload } from "../../ImageUpload";
import { CERTIFICATION_TYPES, PLATFORMS } from "./constants";
import type { CertificationFormState } from "./types";
import type { PreviewStatus } from "./useCertificationForm";

export interface CertFieldProps {
  form: CertificationFormState;
  updateForm: (updates: Partial<CertificationFormState>) => void;
  theme: "light" | "dark";
  /** Prefix for this drawer's field ids. */
  idp: string;
  /** Drawing a PDF's first page for the site. */
  previewStatus?: PreviewStatus;
}

const CUSTOM = "__custom__";
/** The badge colour the site stores for a platform outside the list. */
const OTHER_COLOR = PLATFORMS.find((p) => p.value === "Other")?.color ?? "";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
].map((label, i) => ({ value: String(i + 1).padStart(2, "0"), label }));

const YEARS = (() => {
  const now = new Date().getFullYear();
  const out: { value: string; label: string }[] = [];
  for (let y = now; y >= now - 20; y--) out.push({ value: String(y), label: String(y) });
  return out;
})();

const PLATFORM_OPTIONS = [
  ...PLATFORMS.map((p) => ({
    value: p.value,
    label: p.value,
    icon: <PlatformLogo platformName={p.value} className="cr-logo-sm" />,
  })),
  { value: CUSTOM, label: "Another platform" },
];

const TYPE_OPTIONS = [
  { value: "", label: "Not set" },
  ...CERTIFICATION_TYPES.map((t) => ({ value: t, label: t })),
  { value: CUSTOM, label: "Another type" },
];

const isCustomPlatform = (p: string) =>
  p === CUSTOM || (!!p && !PLATFORMS.some((x) => x.value === p));
const isCustomType = (t: string) => t === CUSTOM || (!!t && !CERTIFICATION_TYPES.includes(t));
/** The typed name, not the "another" marker. */
const typed = (v: string) => (v === CUSTOM ? "" : v);

/** What it is, who gave it, where and when. */
export const DetailsFields: React.FC<CertFieldProps> = ({ form, updateForm, theme, idp }) => {
  const customPlatform = isCustomPlatform(form.platform);
  const customType = isCustomType(form.certificationType);
  return (
    <>
      <div className="lp-form-field lp-span">
        <label htmlFor={`${idp}-title`} className="lp-label">
          Title
        </label>
        <input
          id={`${idp}-title`}
          type="text"
          required
          value={form.title}
          onChange={(e) => updateForm({ title: e.target.value })}
          className="dash-field"
          placeholder="Like AWS Cloud Practitioner"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-issuer`} className="lp-label">
          Issuer
        </label>
        <input
          id={`${idp}-issuer`}
          type="text"
          required
          value={form.issuer}
          onChange={(e) => updateForm({ issuer: e.target.value })}
          className="dash-field"
          placeholder="Like Amazon Web Services"
        />
      </div>
      <div className="lp-form-field">
        <span id={`${idp}-platform`} className="lp-label">
          Platform
        </span>
        <CustomSelect
          value={customPlatform ? CUSTOM : form.platform}
          onChange={(v) =>
            updateForm(
              v === CUSTOM
                ? { platform: CUSTOM, platformColor: OTHER_COLOR, platformIconUrl: "" }
                : {
                    platform: v,
                    platformColor: PLATFORMS.find((p) => p.value === v)?.color ?? OTHER_COLOR,
                    platformIconUrl: "",
                  },
            )
          }
          options={PLATFORM_OPTIONS}
          theme={theme}
          labelId={`${idp}-platform`}
          placeholder="Choose a platform"
          searchable
        />
      </div>
      {customPlatform && (
        <>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-platform-name`} className="lp-label">
              Platform name
            </label>
            <input
              id={`${idp}-platform-name`}
              type="text"
              required
              value={typed(form.platform)}
              onChange={(e) => updateForm({ platform: e.target.value || CUSTOM })}
              className="dash-field"
              placeholder="Like Pluralsight"
            />
          </div>
          <div className="lp-form-field lp-span">
            <ImageUpload
              value={form.platformIconUrl}
              onChange={(url) => updateForm({ platformIconUrl: url })}
              label="Platform logo (optional)"
              theme={theme}
              maxSizeMB={2}
              accept="image/*"
            />
          </div>
        </>
      )}
      <div className="lp-form-field">
        <span id={`${idp}-month`} className="lp-label">
          Month earned
        </span>
        <CustomSelect
          value={form.dateMonth}
          onChange={(v) => updateForm({ dateMonth: v })}
          options={[{ value: "", label: "Not set" }, ...MONTHS]}
          theme={theme}
          labelId={`${idp}-month`}
          placeholder="Month"
        />
      </div>
      <div className="lp-form-field">
        <span id={`${idp}-year`} className="lp-label">
          Year earned
        </span>
        <CustomSelect
          value={form.dateYear}
          onChange={(v) => updateForm({ dateYear: v })}
          options={YEARS}
          theme={theme}
          labelId={`${idp}-year`}
          placeholder="Year"
          searchable
        />
      </div>
      <div className="lp-form-field">
        <span id={`${idp}-type`} className="lp-label">
          Type
        </span>
        <CustomSelect
          value={customType ? CUSTOM : form.certificationType}
          onChange={(v) => updateForm({ certificationType: v })}
          options={TYPE_OPTIONS}
          theme={theme}
          labelId={`${idp}-type`}
          placeholder="Choose a type"
        />
      </div>
      {customType && (
        <div className="lp-form-field">
          <label htmlFor={`${idp}-type-name`} className="lp-label">
            Type name
          </label>
          <input
            id={`${idp}-type-name`}
            type="text"
            value={typed(form.certificationType)}
            onChange={(e) => updateForm({ certificationType: e.target.value || CUSTOM })}
            className="dash-field"
            placeholder="Like Micro-credential"
          />
        </div>
      )}
      <div className="lp-form-field">
        <label htmlFor={`${idp}-credential`} className="lp-label">
          Credential ID
        </label>
        <input
          id={`${idp}-credential`}
          type="text"
          value={form.credential}
          onChange={(e) => updateForm({ credential: e.target.value })}
          className="dash-field mono"
          placeholder="Optional"
        />
      </div>
    </>
  );
};

/** Where to check it and download it, and the certificate itself. */
export const LinksFileFields: React.FC<CertFieldProps> = ({
  form,
  updateForm,
  theme,
  idp,
  previewStatus = "idle",
}) => (
  <>
    <div className="lp-form-field">
      <label htmlFor={`${idp}-verify`} className="lp-label">
        Verify link
      </label>
      <input
        id={`${idp}-verify`}
        type="url"
        value={form.verifyLink}
        onChange={(e) => updateForm({ verifyLink: e.target.value })}
        className="dash-field"
        placeholder="https://…"
      />
    </div>
    <div className="lp-form-field">
      <label htmlFor={`${idp}-download`} className="lp-label">
        Download link
      </label>
      <input
        id={`${idp}-download`}
        type="url"
        value={form.downloadLink}
        onChange={(e) => updateForm({ downloadLink: e.target.value })}
        className="dash-field"
        placeholder="https://…"
      />
    </div>
    <div className="lp-form-field lp-span">
      <ImageUpload
        value={form.image}
        onChange={(url) => updateForm({ image: url })}
        label="Certificate (image or PDF, optional)"
        theme={theme}
        allowPdf
        maxSizeMB={10}
        pdfPreview={form.previewOf === form.image ? form.previewImage : undefined}
        note={
          previewStatus === "making"
            ? "Making a picture of the first page for the site…"
            : previewStatus === "failed"
              ? "Couldn't make a picture of this PDF. The site links to the file instead."
              : form.previewOf === form.image && form.previewImage
                ? "The site shows this page and links to the PDF."
                : null
        }
      />
    </div>
  </>
);
