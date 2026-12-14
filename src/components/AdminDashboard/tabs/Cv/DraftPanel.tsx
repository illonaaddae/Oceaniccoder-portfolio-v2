// Drafts for one experience or project row: on a project, a button that asks
// the server for a role line and bullets; on either, once a draft is stored
// (by that button or by the CV import), the draft to edit and approve or
// discard. Nothing here reaches the CV until Approve; the server
// keeps drafts apart from approved text.
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { cvApi } from "@/services/api/cv";
import type { CvEntry } from "@/types/cv";
import { useConfirm } from "../../ConfirmContext";
import {
  Button,
  FormError,
  TextField,
  focusField,
  muted,
  strong,
  useFocusAfterRender,
} from "../Finance/ui";
import type { SectionRow } from "./cvItems";
import type { CvState } from "./useCv";

type Draft = NonNullable<CvEntry["draft"]>;

export const draftButtonId = (rowId: string) => `cv-draft-${rowId}`;
const panelId = (rowId: string) => `cv-draft-panel-${rowId}`;

type FocusLater = ReturnType<typeof useFocusAfterRender>;

function DraftEditor({
  row,
  draft,
  state,
  focusLater,
  onDirty,
}: {
  row: SectionRow;
  draft: Draft;
  state: CvState;
  // From DraftPanel, which stays mounted after this editor goes with the draft.
  focusLater: FocusLater;
  onDirty?: (dirty: boolean) => void;
}) {
  // An imported project keeps the line under its name as its subtitle; an
  // empty role line starts with it, so the box shows what the CV prints.
  const [roleLine, setRoleLine] = useState(
    draft.roleLine || (row.section === "projects" ? (row.values.subtitle ?? "") : ""),
  );
  const [bullets, setBullets] = useState(draft.bullets);
  const snapshot = JSON.stringify([roleLine, bullets]);
  const opened = useRef(snapshot);
  const dirty = snapshot !== opened.current;
  const dirtyRef = useRef(onDirty);
  dirtyRef.current = onDirty;
  useEffect(() => dirtyRef.current?.(dirty), [dirty]);
  useEffect(() => () => dirtyRef.current?.(false), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ name: string; message: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const confirm = useConfirm();
  const errorFor = (name: string) => (fieldError?.name === name ? fieldError.message : null);
  // A project's role line is its "Personal project | Web app" line; a job
  // usually has none.
  const roleLineRequired = row.section === "projects";

  const afterChange = (message: string) => {
    state.announce(message);
    // Back to the Draft button once the draft has gone, else the row's name.
    focusLater(
      () =>
        document.getElementById(draftButtonId(row.id))?.querySelector("button") ??
        document.getElementById(`cv-row-${row.id}-name`),
    );
  };

  async function run(change: () => Promise<unknown>, done: string, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFieldError(null);
    try {
      await change();
      afterChange(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function approve(e: React.FormEvent) {
    e.preventDefault();
    const kept = bullets.map((b) => b.trim()).filter(Boolean);
    if (roleLineRequired && !roleLine.trim()) {
      setFieldError({ name: "draft-role-line", message: "Enter a role line." });
      return focusField(formRef.current, "draft-role-line");
    }
    if (kept.length === 0) {
      setFieldError({ name: "draft-bullet-0", message: "Keep at least one bullet." });
      return focusField(formRef.current, "draft-bullet-0");
    }
    void run(
      () =>
        state.mutate((version) =>
          cvApi.approveDraft(row.id, { roleLine: roleLine.trim(), bullets: kept }, version),
        ),
      `Approved ${row.name}`,
      "Couldn't approve the draft.",
    );
  }

  async function discard() {
    const ok = await confirm({
      message: `Discard the draft for ${row.name}?`,
      description: "The AI's text goes; anything already approved stays.",
      confirmLabel: "Discard",
      variant: "danger",
    });
    if (!ok) return;
    await run(
      () => state.mutate((version) => cvApi.discardDraft(row.id, version)),
      `Discarded the draft for ${row.name}`,
      "Couldn't discard the draft.",
    );
  }

  return (
    <section id={panelId(row.id)} aria-label={`AI draft for ${row.name}`} className="cv-draft">
      <p className="mb-3 text-xs font-semibold" style={muted}>
        Written by AI. Check every line before approving.
      </p>
      <form ref={formRef} onSubmit={approve} className="space-y-3" noValidate>
        <TextField
          label={roleLineRequired ? "Role line" : "Role line (optional)"}
          name="draft-role-line"
          value={roleLine}
          onChange={(v) => {
            setRoleLine(v);
            setFieldError(null);
          }}
          maxLength={160}
          hint={
            roleLineRequired
              ? "The line printed under the project's name, such as Personal project | Web app."
              : undefined
          }
          error={errorFor("draft-role-line")}
        />
        {bullets.map((bullet, index) => (
          <TextField
            // Bullets are edited in place and never reordered.
            // eslint-disable-next-line react/no-array-index-key
            key={index}
            label={`Bullet ${index + 1}`}
            name={`draft-bullet-${index}`}
            value={bullet}
            onChange={(v) => {
              setBullets((all) => all.map((b, i) => (i === index ? v : b)));
              setFieldError(null);
            }}
            maxLength={300}
            error={errorFor(`draft-bullet-${index}`)}
          />
        ))}
        {draft.warnings.length > 0 && (
          <div>
            <p className="text-xs font-semibold" style={muted}>
              The AI flagged
            </p>
            <ul className="list-disc pl-5 text-sm" style={strong}>
              {draft.warnings.map((w, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            Approve
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void discard()}>
            Discard
          </Button>
        </div>
      </form>
    </section>
  );
}

const TEXT_SECTIONS = new Set(["experience", "projects"]);

/**
 * The draft part of an experience or project row. The "Draft with AI" button
 * is on projects only, and only while AI is on; an imported draft shows on
 * either.
 */
export function DraftPanel({
  row,
  state,
  onDirty,
}: {
  row: SectionRow;
  state: CvState;
  /** Told whenever the draft's form starts or stops having unsaved edits. */
  onDirty?: (dirty: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusLater = useFocusAfterRender();
  if (!TEXT_SECTIONS.has(row.section) || row.orphan) return null;

  const draft = row.entry?.draft ?? null;
  // Keyed on the draft, so a new draft refills the form.
  if (draft)
    return (
      <DraftEditor
        key={draft.createdAt}
        row={row}
        draft={draft}
        state={state}
        focusLater={focusLater}
        onDirty={onDirty}
      />
    );

  const { ai } = state.data;
  if (row.section !== "projects" || !ai.enabled) return null;
  if (ai.used >= ai.cap)
    return (
      <p className="mt-2 text-xs" style={muted}>
        No AI drafts left today.
      </p>
    );

  async function ask() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await state.mutate((version) => cvApi.draft(row.id, version));
      state.announce(`Draft ready for ${row.name}`);
      focusLater(() =>
        document
          .getElementById(panelId(row.id))
          ?.querySelector<HTMLElement>('[name="draft-role-line"]'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't draft that.");
      // A failed call still used one of today's drafts; show the new count.
      void state.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-2">
      <div id={draftButtonId(row.id)}>
        <Button
          label={busy ? `Drafting: ${row.name}` : `Draft with AI: ${row.name}`}
          disabled={busy}
          onClick={() => void ask()}
        >
          {busy ? "Drafting…" : "Draft with AI"}
        </Button>
      </div>
      <FormError message={error} />
    </div>
  );
}
