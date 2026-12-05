// Imports the owner's current CV: the browser reads the PDF's text, the
// server sorts it into sections (importPreview, nothing stored), the owner
// unticks what she doesn't want, and importApply adds the rest. The PDF
// itself never leaves the computer.
import { useContext, useEffect, useId, useState } from "react";
import { cvApi } from "@/services/api/cv";
import { readPdfText } from "@/utils/pdfText";
import type { CvImportApply, CvImportItem, CvImportPreview, CvSection } from "@/types/cv";
import {
  Button,
  FinanceThemeContext,
  FormError,
  focusRing,
  muted,
  strong,
  useFocusAfterRender,
} from "../Finance/ui";
import { SECTION_LABEL } from "./cvItems";
import type { useCv } from "./useCv";

type CvState = ReturnType<typeof useCv>;

const SECTIONS: CvSection[] = ["education", "experience", "projects", "certifications"];

const EMPTY_HEADER: CvImportApply["header"] = { name: "", title: "", lines: [], links: [] };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const message = (err: unknown) =>
  err instanceof Error && err.message ? err.message : "Something went wrong. Try again.";

/** The name an imported item is known by. */
const nameOf = (item: CvImportItem) =>
  (item.section === "education" || item.section === "experience"
    ? item.fields.org
    : item.fields.title) ?? "";

/** The line under an item's name: degree or job title, and the dates. */
function detailOf(item: CvImportItem) {
  const second = item.section === "experience" ? item.fields.title : item.fields.subtitle;
  return [second, item.fields.period].filter(Boolean).join(", ");
}

function noteOf(item: CvImportItem) {
  if (!item.match) return "New, CV only";
  if (item.match.source) return `Matches your site's ${item.match.label}`;
  return `Already on your CV as ${item.match.label}`;
}

/** The lists the profile takes, each ticked as a whole. */
const LISTS = [
  { key: "skills", label: "Skills" },
  { key: "awards", label: "Awards" },
  { key: "coCurricular", label: "Co-curricular" },
  { key: "footnotes", label: "Footnotes" },
] as const;
type ListKey = (typeof LISTS)[number]["key"];

function Check({
  id,
  label,
  note,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  // The whole row is the label, so it is one large target; the name alone
  // names the box and the note describes it.
  return (
    <li>
      <label htmlFor={id} className="flex min-h-11 w-full cursor-pointer items-start gap-3 py-1.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-labelledby={`${id}-name`}
          aria-describedby={note ? `${id}-note` : undefined}
          className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-oceanic-600"
        />
        <span className="min-w-0">
          <span id={`${id}-name`} className="block text-sm font-semibold" style={strong}>
            {label}
          </span>
          {note && (
            <span id={`${id}-note`} className="block text-sm" style={muted}>
              {note}
            </span>
          )}
        </span>
      </label>
    </li>
  );
}

export function ImportFlow({
  state,
  onDone,
  onPending,
}: {
  state: CvState;
  onDone: () => void;
  /** True while a read CV waits for "Add to my CV", so the tab can say so elsewhere. */
  onPending?: (pending: boolean) => void;
}) {
  const id = useId();
  const service = state.data.ai.service || "the AI service";
  const [preview, setPreview] = useState<CvImportPreview | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"reading" | "adding" | null>(null);
  // The browser's file box empties itself, so the name is shown while reading.
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const focusLater = useFocusAfterRender();
  // Told in the same update as the preview, not from an effect: an effect's
  // extra render would use up a focus request before its target is drawn.
  const showPreview = (next: CvImportPreview | null) => {
    setPreview(next);
    onPending?.(next !== null);
  };
  // Leaving the import (adding it, or "Fill it in myself") ends the wait.
  useEffect(() => () => onPending?.(false), [onPending]);
  const theme = useContext(FinanceThemeContext);

  const ticked = (key: string) => !skipped.has(key);
  const tick = (key: string, on: boolean) =>
    setSkipped((s) => {
      const next = new Set(s);
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });

  async function read(file: File | undefined) {
    if (!file || busy) return;
    setFileName(file.name);
    setBusy("reading");
    setError(null);
    let sent = false;
    try {
      const text = await readPdfText(file);
      sent = true;
      const found = await cvApi.importPreview(text, state.data.version);
      showPreview(found);
      setSkipped(new Set());
      focusLater(() => document.getElementById(`${id}-review`));
    } catch (err) {
      setError(message(err));
      // A failed import still used one of today's drafts; show the new count.
      if (sent) void state.reload();
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!preview || busy) return;
    const list = <K extends ListKey>(key: K) => (ticked(key) ? preview[key] : []);
    const body: CvImportApply = {
      header: ticked("header") ? preview.header : EMPTY_HEADER,
      awards: list("awards"),
      coCurricular: list("coCurricular"),
      skills: list("skills"),
      footnotes: list("footnotes"),
      items: preview.items
        .filter((item) => ticked(item.key))
        .map(({ section, fields, text }) => ({ section, fields, text })),
    };
    setBusy("adding");
    setError(null);
    try {
      const result = await state.mutate((version) => cvApi.importApply(body, version));
      // The server fills the profile only once it has a name.
      const wanted =
        body.header.title ||
        body.header.lines.length > 0 ||
        body.header.links.length > 0 ||
        LISTS.some(({ key }) => body[key].length > 0);
      const waiting =
        wanted && result.profileFilled.length === 0 && !state.data.profile?.header.name
          ? ". Add your name in Profile to add your header and lists"
          : "";
      state.announce(
        `Added ${plural(result.added, "item")}${result.kept ? ` with your CV's points for ${plural(result.kept, "item")}` : ""}${waiting}`,
      );
      onDone();
    } catch (err) {
      setError(message(err));
      setBusy(null);
      // A refused add may mean the CV changed; load it so trying again can work.
      void state.reload();
    }
  }

  if (!preview) {
    const inputId = `${id}-pdf`;
    return (
      <section aria-labelledby={`${id}-start`} className="glass-card mb-6 rounded-xl p-4 sm:p-5">
        <h2 id={`${id}-start`} className="text-base font-semibold" style={strong}>
          Get started
        </h2>
        <p className="mt-1 max-w-prose text-sm" style={muted}>
          Your CV is empty. Import the CV you already have and check what we found before anything
          is added, or fill it in yourself.
        </p>
        <div className="mt-4 flex flex-col gap-1">
          <label htmlFor={inputId} className="text-sm font-semibold" style={strong}>
            Import my current CV (PDF)
          </label>
          <input
            id={inputId}
            type="file"
            accept="application/pdf,.pdf"
            aria-describedby={`${id}-privacy`}
            aria-disabled={busy ? true : undefined}
            onClick={(e) => {
              if (busy) e.preventDefault();
            }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Cleared so choosing the same file again reads it again.
              e.target.value = "";
              void read(file);
            }}
            className={`min-h-11 max-w-full rounded-lg text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-oceanic-600 file:px-3 file:font-semibold file:text-white hover:file:bg-oceanic-700 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${focusRing(theme)}`}
            style={muted}
          />
          <p id={`${id}-privacy`} className="max-w-prose text-sm" style={muted}>
            The PDF stays on this computer. Your phone number, email address and links are read
            here; the rest of the text is sent to {service} to sort into sections.
            {service === "Google Gemini" &&
              " Google Gemini's free tier may use it to improve Google's products."}
          </p>
        </div>
        <p role="status" className="mt-3 text-sm" style={muted}>
          {busy === "reading"
            ? `Reading ${fileName || "your CV"}. This can take half a minute…`
            : ""}
        </p>
        <FormError message={error} />
        <div className="mt-4">
          <Button variant="secondary" disabled={busy !== null} onClick={onDone}>
            Fill it in myself
          </Button>
        </div>
      </section>
    );
  }

  const header = preview.header;
  const headerNote = [header.title, ...header.lines].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby={`${id}-review`} className="glass-card mb-6 rounded-xl p-4 sm:p-5">
      <h2
        id={`${id}-review`}
        tabIndex={-1}
        className="text-base font-semibold outline-none"
        style={strong}
      >
        Here&apos;s what we found
      </h2>
      <p className="mt-1 max-w-prose text-sm" style={muted}>
        Untick anything you don&apos;t want. Your CV will match this PDF: its points, dates and
        order. Portfolio items it leaves out are kept off, and ones you add later show up as new.
        Text you have already approved is never replaced.
      </p>

      {(header.name || header.title || header.lines.length > 0 || header.links.length > 0) && (
        <ul className="mt-4">
          <Check
            id={`${id}-header`}
            label={header.name ? `Header: ${header.name}` : "Header (no name found)"}
            note={headerNote || undefined}
            checked={ticked("header")}
            onChange={(on) => tick("header", on)}
          />
        </ul>
      )}

      {SECTIONS.map((section) => {
        const items = preview.items.filter((i) => i.section === section);
        if (items.length === 0) return null;
        return (
          <fieldset key={section} className="mt-4 min-w-0">
            <legend className="text-sm font-semibold uppercase tracking-wide" style={muted}>
              {SECTION_LABEL[section]}
            </legend>
            <ul>
              {items.map((item) => (
                <Check
                  key={item.key}
                  id={`${id}-${item.key.replace(":", "-")}`}
                  label={nameOf(item)}
                  note={[detailOf(item), noteOf(item)].filter(Boolean).join(". ")}
                  checked={ticked(item.key)}
                  onChange={(on) => tick(item.key, on)}
                />
              ))}
            </ul>
          </fieldset>
        );
      })}

      {LISTS.some(({ key }) => preview[key].length > 0) && (
        <fieldset className="mt-4 min-w-0">
          <legend className="text-sm font-semibold uppercase tracking-wide" style={muted}>
            Profile lists
          </legend>
          <ul>
            {LISTS.filter(({ key }) => preview[key].length > 0).map(({ key, label }) => (
              <Check
                key={key}
                id={`${id}-${key}`}
                label={`${label} (${preview[key].length})`}
                note="Added only if the list in your profile is empty."
                checked={ticked(key)}
                onChange={(on) => tick(key, on)}
              />
            ))}
          </ul>
        </fieldset>
      )}

      <div className="mt-4 flex flex-col gap-2">
        <p role="status" className="text-sm" style={muted}>
          {busy === "adding" ? "Adding to your CV…" : ""}
        </p>
        <FormError message={error} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy !== null} onClick={() => void apply()}>
            Add to my CV
          </Button>
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() => {
              showPreview(null);
              focusLater(() => document.getElementById(`${id}-pdf`));
              setError(null);
            }}
          >
            Choose another PDF
          </Button>
        </div>
      </div>
    </section>
  );
}
