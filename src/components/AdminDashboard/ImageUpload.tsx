import React, { useId } from "react";
import { LuExternalLink, LuFileText, LuImagePlus, LuLoader, LuX } from "react-icons/lu";
import type { ImageUploadProps } from "./ImageUpload/types";
import { useImageUpload } from "./ImageUpload/useImageUpload";
import "./ImageUpload/imageUpload.css";

/**
 * An image (or PDF) for a record: the current one with Remove, a button to
 * upload (or drop a file on it), and a field for pasting a link instead.
 */
export const ImageUpload: React.FC<ImageUploadProps> = ({
  value,
  onChange,
  label = "Image",
  className = "",
  accept = "image/*",
  maxSizeMB = 5,
  allowPdf = false,
  isPdfValue = false,
  pdfPreview,
  note,
}) => {
  const id = useId();
  const {
    uploading,
    error,
    dragOver,
    isPdf,
    fileInputRef,
    acceptTypes,
    handleInputChange,
    handleDrop,
    handleDragOver,
    handleDragLeave,
    handleClick,
    handleClear,
    handleImageError,
  } = useImageUpload({ value, onChange, maxSizeMB, allowPdf, isPdfValue, accept });

  const kind = allowPdf ? "file" : "image";
  const types = allowPdf ? "PNG, JPG, WebP or PDF" : "PNG, JPG or WebP";

  return (
    <div
      className={`iu ${className}`}
      role="group"
      aria-labelledby={label ? `${id}-label` : undefined}
      aria-label={label ? undefined : "Upload an image"}
    >
      {label && (
        <span id={`${id}-label`} className="lp-label">
          {label}
        </span>
      )}

      {value && (
        <div className="iu-preview">
          {isPdf ? (
            <div className="iu-pdf">
              {pdfPreview ? (
                <img
                  src={pdfPreview}
                  alt={label ? `First page of the ${label.toLowerCase()}` : "First page of the PDF"}
                  className="iu-pdf-page"
                />
              ) : (
                <LuFileText aria-hidden="true" />
              )}
              <a href={value} target="_blank" rel="noopener noreferrer" className="iu-pdf-link">
                View the PDF <LuExternalLink aria-hidden="true" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          ) : (
            <img
              src={value}
              alt={label ? `Current ${label.toLowerCase()}` : "Current image"}
              onError={() => {
                if (allowPdf) handleImageError();
              }}
            />
          )}
          <button type="button" className="iu-remove" onClick={handleClear}>
            <LuX aria-hidden="true" /> Remove
          </button>
        </div>
      )}
      {value && note && (
        <p className="lp-hint iu-note" aria-live="polite">
          {note}
        </p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={acceptTypes}
        onChange={handleInputChange}
        hidden
        tabIndex={-1}
        aria-hidden="true"
      />
      <button
        type="button"
        className="iu-drop"
        data-over={dragOver || undefined}
        aria-busy={uploading || undefined}
        aria-describedby={`${id}-types`}
        onClick={() => {
          // aria-disabled-style guard: a disabled button would drop focus.
          if (!uploading) handleClick();
        }}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {uploading ? (
          <LuLoader className="iu-icon lp-spin" aria-hidden="true" />
        ) : (
          <LuImagePlus className="iu-icon" aria-hidden="true" />
        )}
        <span className="iu-drop-text">
          {uploading
            ? "Uploading…"
            : value
              ? `Upload a different ${kind}`
              : `Upload an ${kind}, or drop one here`}
        </span>
        <span id={`${id}-types`} className="iu-types">
          {types}, up to {maxSizeMB} MB
        </span>
      </button>
      <p className="sr-only" role="status">
        {uploading ? `Uploading the ${kind}.` : ""}
      </p>

      {error && (
        <p className="lp-field-error" role="alert">
          {error}
        </p>
      )}

      <div className="iu-url">
        <label htmlFor={`${id}-url`} className="iu-url-label">
          Or paste a link to the {kind}
        </label>
        <input
          id={`${id}-url`}
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://…"
          className="dash-field"
        />
      </div>
    </div>
  );
};

export default ImageUpload;
