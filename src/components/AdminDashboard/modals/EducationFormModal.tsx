import React, { useId, useState } from "react";
import { LuGraduationCap, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { programmeTitle } from "../tabs/Education/eduView";
import { ProgrammeFields, SchoolFields } from "./EducationForm/Fields";
import { useEducationForm } from "./EducationForm/useEducationForm";
import type { EducationFormModalProps } from "./EducationForm/types";
import "../tabs/Education/education.css";

export type { EducationFormModalProps };

type Part = "programme" | "school";
const PARTS: { key: Part; label: string }[] = [
  { key: "programme", label: "Programme" },
  { key: "school", label: "School" },
];

/**
 * A programme, added or edited in the side drawer, in two parts. Every part
 * stays mounted, and Save sends them all.
 */
export const EducationFormModal: React.FC<EducationFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingEducation,
  onDelete,
}) => {
  const e = useEducationForm({ isOpen, onClose, onSubmit, editingEducation });
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [part, setPart] = useState<Part>("programme");
  const [deleting, setDeleting] = useState(false);
  const [startError, setStartError] = useState(false);

  // A new programme, or another one, starts on Programme.
  const openKey = isOpen ? (editingEducation?.$id ?? "new") : "";
  const [shownFor, setShownFor] = useState(openKey);
  if (openKey !== shownFor) {
    setShownFor(openKey);
    setPart("programme");
    setStartError(false);
  }

  const name = editingEducation ? programmeTitle(editingEducation) : "";

  const close = async () => {
    if (e.isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const remove = async () => {
    if (!editingEducation || !onDelete || deleting) return;
    const ok = await confirm({
      message: `Delete "${name}"?`,
      description: "It comes off the About page.",
      confirmLabel: "Delete programme",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete(editingEducation.$id);
      toast.success(`Deleted "${name}".`);
      onClose();
    } catch {
      toast.error("Couldn't delete the programme. Try again.");
    } finally {
      setDeleting(false);
    }
  };

  // A required field on a hidden part: show that part so the browser can point at it.
  const onInvalid = (ev: React.FormEvent<HTMLFormElement>) => {
    const sec = (ev.target as HTMLElement).closest<HTMLElement>("[data-part]");
    const want = sec?.dataset.part as Part | undefined;
    if (want && want !== part) setPart(want);
  };

  // The start year is a dropdown, not a native control: its check is ours.
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    if (!e.form.startYear) {
      ev.preventDefault();
      setStartError(true);
      setPart("programme");
      const form = ev.currentTarget;
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[data-field="start-year"] [role="combobox"]')?.focus(),
      );
      return;
    }
    void e.handleSubmit(ev);
  };

  const title = editingEducation ? "Edit programme" : "New programme";
  const fieldProps = { form: e.form, updateForm: e.updateForm, theme, idp };

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      size="wide"
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuGraduationCap />
        </span>
      }
      title={title}
      subtitle={editingEducation ? name : "Add it, then save"}
      bar={
        <div className="dash-pills lp-dform-nav" role="group" aria-label="Part of the form">
          {PARTS.map((s) => (
            <button
              key={s.key}
              type="button"
              className="dash-pill"
              aria-pressed={part === s.key}
              aria-controls={`${idp}-${s.key}`}
              onClick={() => setPart(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
      }
      footer={
        <>
          <button
            type="submit"
            form={formId}
            className="rd-btn rd-btn-primary cw-btn"
            aria-disabled={e.loading || undefined}
            aria-busy={e.loading || undefined}
            onClick={(ev) => {
              if (e.loading) ev.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {e.loading ? "Saving…" : editingEducation ? "Save changes" : "Add programme"}
          </button>
          {editingEducation && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete programme"}
            </button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={submit}
        onInvalidCapture={onInvalid}
        className="lp-dform"
        aria-label={title}
      >
        <section
          id={`${idp}-programme`}
          data-part="programme"
          className="lp-dsec"
          hidden={part !== "programme"}
          aria-label="Programme"
        >
          <ProgrammeFields {...fieldProps} startError={startError && !e.form.startYear} />
        </section>
        <section
          id={`${idp}-school`}
          data-part="school"
          className="lp-dsec"
          hidden={part !== "school"}
          aria-label="School"
        >
          <SchoolFields {...fieldProps} />
        </section>
      </form>
    </DetailDrawer>
  );
};
