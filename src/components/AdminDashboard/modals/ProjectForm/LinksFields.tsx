import React, { useRef, useState } from "react";
import { LuLoader, LuUpload, LuX } from "react-icons/lu";
import { uploadVideo } from "@/services/api/storage";
import type { FormFieldProps } from "./types";

/** The live site, the code and a demo video (a link, or an MP4 uploaded here). */
export const LinksFields: React.FC<FormFieldProps> = ({ form, setForm, idp }) => {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const url = await uploadVideo(file);
      setForm((f) => ({ ...f, demoVideoUrl: url }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The upload failed. Try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const isHostedVideo = !!form.demoVideoUrl && /\.(mp4|webm|ogg)(\?|$)/i.test(form.demoVideoUrl);

  return (
    <>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-live`} className="lp-label">
          Live URL
        </label>
        <input
          id={`${idp}-live`}
          type="url"
          value={form.liveUrl}
          onChange={(e) => setForm({ ...form, liveUrl: e.target.value })}
          className="dash-field"
          placeholder="https://myproject.com"
        />
      </div>
      <div className="lp-form-field">
        <label htmlFor={`${idp}-github`} className="lp-label">
          GitHub URL
        </label>
        <input
          id={`${idp}-github`}
          type="url"
          value={form.githubUrl}
          onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
          className="dash-field"
          placeholder="https://github.com/…"
        />
      </div>
      <div className="lp-form-field lp-span">
        <label htmlFor={`${idp}-video`} className="lp-label">
          Demo video
        </label>
        <input
          id={`${idp}-video`}
          type="url"
          value={form.demoVideoUrl}
          onChange={(e) => setForm({ ...form, demoVideoUrl: e.target.value })}
          className="dash-field"
          placeholder="An MP4, YouTube or Loom link"
          aria-describedby={`${idp}-video-hint${error ? ` ${idp}-video-error` : ""}`}
        />
        <div className="lp-toggles">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/ogg"
            aria-label="Upload a demo video file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
            hidden
          />
          <button
            type="button"
            onClick={() => {
              if (!uploading) fileInputRef.current?.click();
            }}
            aria-disabled={uploading || undefined}
            aria-busy={uploading || undefined}
            className="rd-btn rd-btn-secondary cw-btn"
          >
            {uploading ? (
              <>
                <LuLoader className="lp-spin" aria-hidden="true" /> Uploading…
              </>
            ) : (
              <>
                <LuUpload aria-hidden="true" /> Upload an MP4
              </>
            )}
          </button>
          {isHostedVideo && (
            <button
              type="button"
              onClick={() => {
                setForm({ ...form, demoVideoUrl: "" });
                setError(null);
              }}
              className="rd-btn rd-btn-secondary cw-btn"
            >
              <LuX aria-hidden="true" /> Remove video
            </button>
          )}
        </div>
        <p role="status" className="sr-only">
          {uploading ? "Uploading the video." : ""}
        </p>
        {error && (
          <p id={`${idp}-video-error`} className="lp-field-error" role="alert">
            {error}
          </p>
        )}
        <p id={`${idp}-video-hint`} className="lp-hint">
          An uploaded MP4 (up to 50 MB) plays inline reliably. YouTube and Loom links can show a bot
          check, so upload where you can.
        </p>
      </div>
    </>
  );
};
