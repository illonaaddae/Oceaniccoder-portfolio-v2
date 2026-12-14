import React, { useEffect, useId, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuExternalLink,
  LuFileText,
  LuHash,
  LuImage,
  LuPenLine,
  LuSave,
  LuUndo2,
} from "react-icons/lu";
import { PERSON } from "@/redesign/data";
import type { About } from "@/types";
import { defaultAboutText } from "@/redesign/aboutText";
import ImageUpload from "../../ImageUpload";
import { useDash } from "../../shell/DashContext";
import {
  NUMBER_KEYS,
  PUBLISHED_CV,
  TEXT_KEYS,
  followNumber,
  sameForm,
  toForm,
  toSave,
  usesPublishedCv,
  validCount,
  type AboutForm,
  type NumberKey,
  type TextKey,
} from "./aboutForm";
import "../Overview/overview.css";
import "../shared/listPage.css";
import "./about.css";

/** The published CV's file, for the Open link (the dev server has no /cv). */
const PUBLISHED_FILE =
  "https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf";

const LABELS: Record<NumberKey, string> = {
  yearsExperience: "Years building",
  studentsMentored: "Students mentored",
  techTalks: "Tech talks given",
};

const WORDS: Record<TextKey, { label: string; hint?: string; rows?: number; max: number }> = {
  bio: { label: "Bio", rows: 7, max: 1500 },
  summary: { label: "Line under your name", rows: 3, max: 300 },
  story: { label: "Your story", hint: "A blank line starts a new paragraph.", rows: 12, max: 5000 },
  signOff: { label: "Sign-off", max: 150 },
  basedIn: { label: "Based in", max: 80 },
};

interface AboutTabProps {
  theme: "light" | "dark";
  loading: boolean;
  about: About | null;
  onSave: (about: Partial<About>) => Promise<void>;
  isReadOnly?: boolean;
}

function PanelHead({ id, icon: Icon, title }: { id: string; icon: IconType; title: string }) {
  return (
    <div className="ov-ph">
      <span className="ov-chip" aria-hidden="true">
        <Icon />
      </span>
      <h2 id={id} className="ov-ph-title">
        {title}
      </h2>
    </div>
  );
}

/**
 * What the home and About pages read from the About row: three numbers and
 * where Download CV goes. The pages' words are part of the site itself.
 */
export const AboutTab: React.FC<AboutTabProps> = ({
  theme,
  loading,
  about,
  onSave,
  isReadOnly = false,
}) => {
  const { toast } = useDash();
  const idp = useId();
  const saved = useRef<AboutForm>(toForm(about));
  const [form, setForm] = useState<AboutForm>(saved.current);
  const [ownFile, setOwnFile] = useState(!usesPublishedCv(saved.current.resumeUrl));
  const [bad, setBad] = useState<NumberKey[]>([]);
  const [empty, setEmpty] = useState<TextKey[]>([]);
  const [fileMissing, setFileMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputs = useRef<Partial<Record<NumberKey | TextKey, HTMLElement | null>>>({});

  // A fresh read of the row (first load, or after a save) resets the form.
  useEffect(() => {
    saved.current = toForm(about);
    setForm(saved.current);
    setOwnFile(!usesPublishedCv(saved.current.resumeUrl));
    setBad([]);
    setEmpty([]);
    setFileMissing(false);
  }, [about]);

  const dirty = !sameForm(form, saved.current);
  const firstLoad = loading && !about;

  const setNumber = (k: NumberKey, v: string) => {
    setForm((f) => (k === "studentsMentored" ? followNumber(f, v) : { ...f, [k]: v }));
    if (validCount(v)) setBad((b) => b.filter((x) => x !== k));
  };

  const setText = (k: TextKey, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (v.trim()) setEmpty((e) => e.filter((x) => x !== k));
  };

  // The site's own words, with the number as typed (or the site's).
  const original = defaultAboutText(
    validCount(form.studentsMentored) ? Number(form.studentsMentored) : 20,
  );
  const originalOf = (k: TextKey) => (k === "story" ? original.story.join("\n\n") : original[k]);

  const pickCv = (own: boolean) => {
    setOwnFile(own);
    setFileMissing(false);
    const before = saved.current.resumeUrl;
    // Another file starts from the one saved, if it was one.
    setForm((f) => ({
      ...f,
      resumeUrl: own ? (usesPublishedCv(before) ? "" : before) : PUBLISHED_CV,
    }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || saving || !dirty) return;
    const wrong = NUMBER_KEYS.filter((k) => !validCount(form[k]));
    const blank = TEXT_KEYS.filter((k) => !form[k].trim());
    const noFile = ownFile && !form.resumeUrl.trim();
    setBad(wrong);
    setEmpty(blank);
    setFileMissing(noFile);
    const first = blank[0] ?? wrong[0];
    if (first) {
      inputs.current[first]?.focus();
      return;
    }
    if (noFile) return;
    setSaving(true);
    try {
      await onSave(toSave(form));
      saved.current = form;
      toast.success("Saved. The home and About pages show it from their next visit.");
    } catch (err) {
      const why = err instanceof Error && err.message ? err.message : "try again";
      toast.error(`Couldn't save the About page: ${why}.`);
    } finally {
      setSaving(false);
    }
  };

  const shown = (k: NumberKey) => (validCount(form[k]) ? Number(form[k]) : "…");

  return (
    <div className="cw lp abt">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>About</h1>
        </div>
        <div className="cw-head-actions">
          <a
            className="rd-btn rd-btn-secondary cw-btn"
            href="/about"
            target="_blank"
            rel="noopener noreferrer"
          >
            <LuExternalLink aria-hidden="true" /> View About page
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </header>

      {firstLoad ? (
        <div className="abt-panels" aria-hidden="true" data-busy>
          <span className="cw-skel abt-skel" />
          <span className="cw-skel abt-skel" />
        </div>
      ) : (
        <form className="abt-panels" onSubmit={submit} noValidate aria-label="About page details">
          <section className="ov-panel" aria-labelledby={`${idp}-words-h`}>
            <PanelHead id={`${idp}-words-h`} icon={LuPenLine} title="Words" />
            <div className="abt-words">
              {TEXT_KEYS.map((k) => {
                const w = WORDS[k];
                const changed = form[k].trim() !== originalOf(k);
                const describedBy = [
                  w.hint && `${idp}-${k}-hint`,
                  empty.includes(k) && `${idp}-${k}-err`,
                ]
                  .filter(Boolean)
                  .join(" ");
                const common = {
                  id: `${idp}-${k}`,
                  className: w.rows ? "dash-field lp-textarea" : "dash-field",
                  value: form[k],
                  maxLength: w.max,
                  readOnly: isReadOnly,
                  "aria-invalid": empty.includes(k) || undefined,
                  "aria-describedby": describedBy || undefined,
                };
                return (
                  <div key={k} className={`lp-form-field${w.rows ? " lp-span" : ""}`}>
                    <div className="lp-label-row">
                      <label htmlFor={`${idp}-${k}`} className="lp-label">
                        {w.label}
                      </label>
                      {changed && !isReadOnly && (
                        <button
                          type="button"
                          className="abt-reset"
                          onClick={() => setText(k, originalOf(k))}
                        >
                          <LuUndo2 aria-hidden="true" /> Put back the original
                          <span className="sr-only"> {w.label.toLowerCase()}</span>
                        </button>
                      )}
                    </div>
                    {w.rows ? (
                      <textarea
                        {...common}
                        ref={(el) => {
                          inputs.current[k] = el;
                        }}
                        rows={w.rows}
                        onChange={(e) => setText(k, e.target.value)}
                      />
                    ) : (
                      <input
                        {...common}
                        ref={(el) => {
                          inputs.current[k] = el;
                        }}
                        type="text"
                        onChange={(e) => setText(k, e.target.value)}
                      />
                    )}
                    {w.hint && (
                      <p id={`${idp}-${k}-hint`} className="lp-hint">
                        {w.hint}
                      </p>
                    )}
                    {empty.includes(k) && (
                      <p id={`${idp}-${k}-err`} className="lp-field-error">
                        Write something here, or put back the original.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="ov-panel" aria-labelledby={`${idp}-num-h`}>
            <PanelHead id={`${idp}-num-h`} icon={LuHash} title="Numbers" />
            <div className="abt-nums">
              {NUMBER_KEYS.map((k) => (
                <div key={k} className="lp-form-field">
                  <label htmlFor={`${idp}-${k}`} className="lp-label">
                    {LABELS[k]}
                  </label>
                  <input
                    ref={(el) => {
                      inputs.current[k] = el;
                    }}
                    id={`${idp}-${k}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    className="dash-field mono"
                    value={form[k]}
                    readOnly={isReadOnly}
                    onChange={(e) => setNumber(k, e.target.value)}
                    aria-invalid={bad.includes(k) || undefined}
                    aria-describedby={bad.includes(k) ? `${idp}-${k}-err` : undefined}
                  />
                  {bad.includes(k) && (
                    <p id={`${idp}-${k}-err`} className="lp-field-error">
                      A whole number, 1 or more.
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="abt-preview">
              <p className="lp-label" id={`${idp}-prev`}>
                How the About page reads
              </p>
              <dl className="abt-facts" aria-labelledby={`${idp}-prev`}>
                <div>
                  <dt>Based in</dt>
                  <dd>{form.basedIn.trim() || "…"}</dd>
                </div>
                <div>
                  <dt>Building for</dt>
                  <dd>{shown("yearsExperience")}+ years</dd>
                </div>
                <div>
                  <dt>Mentored</dt>
                  <dd>{shown("studentsMentored")}+ students</dd>
                </div>
                <div>
                  <dt>Tech talks</dt>
                  <dd>{shown("techTalks")}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="ov-panel" aria-labelledby={`${idp}-photo-h`}>
            <PanelHead id={`${idp}-photo-h`} icon={LuImage} title="About photo" />
            {form.photo ? (
              <div className="abt-file">
                <ImageUpload
                  value={form.photo}
                  onChange={(url) => setForm((f) => ({ ...f, photo: url }))}
                  label="Photo on the About page"
                  theme={theme}
                  maxSizeMB={10}
                />
              </div>
            ) : (
              <div className="abt-photo">
                <img
                  src={PERSON.photos.headshot}
                  alt="Illona Addae, as the About page shows her now"
                  className="abt-photo-now"
                />
                {!isReadOnly && (
                  <ImageUpload
                    value=""
                    onChange={(url) => setForm((f) => ({ ...f, photo: url }))}
                    label="Use another photo"
                    theme={theme}
                    maxSizeMB={10}
                  />
                )}
              </div>
            )}
          </section>

          <section className="ov-panel" aria-labelledby={`${idp}-cv-h`}>
            <PanelHead id={`${idp}-cv-h`} icon={LuFileText} title="CV" />
            <div className="dash-pills" role="group" aria-labelledby={`${idp}-cv-h`}>
              <button
                type="button"
                className="dash-pill"
                aria-pressed={!ownFile}
                disabled={isReadOnly}
                onClick={() => pickCv(false)}
              >
                My published CV
              </button>
              <button
                type="button"
                className="dash-pill"
                aria-pressed={ownFile}
                disabled={isReadOnly}
                onClick={() => pickCv(true)}
              >
                Another file
              </button>
            </div>

            {ownFile ? (
              <div className="abt-file">
                <ImageUpload
                  value={form.resumeUrl}
                  onChange={(url) => {
                    setForm((f) => ({ ...f, resumeUrl: url }));
                    if (url) setFileMissing(false);
                  }}
                  label="CV file"
                  theme={theme}
                  allowPdf
                  maxSizeMB={10}
                />
                {fileMissing && (
                  <p className="lp-field-error" role="alert">
                    Add a PDF or a link, or choose My published CV.
                  </p>
                )}
              </div>
            ) : (
              <p className="abt-cv-note">
                <a href={PUBLISHED_FILE} target="_blank" rel="noopener noreferrer">
                  Open your published CV<span className="sr-only"> (PDF, opens in a new tab)</span>
                </a>
              </p>
            )}
          </section>

          {!isReadOnly && (
            <div className="abt-bar">
              <p className="abt-bar-note" role="status">
                {dirty ? "Unsaved changes" : ""}
              </p>
              <button
                type="submit"
                className="rd-btn rd-btn-primary cw-btn"
                aria-disabled={saving || !dirty || undefined}
                aria-busy={saving || undefined}
              >
                <LuSave aria-hidden="true" />
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};

export default AboutTab;
