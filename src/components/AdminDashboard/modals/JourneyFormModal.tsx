import React, { useId, useState } from "react";
import { LuBriefcase, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { DetailsFields, RoleFields } from "./JourneyForm/Fields";
import { useJourneyForm } from "./JourneyForm/useJourneyForm";
import type { JourneyFormModalProps } from "./JourneyForm/types";
import "../tabs/Education/education.css";
import "../tabs/Journey/journey.css";

export type { JourneyFormModalProps };

type Part = "role" | "details";
const PARTS: { key: Part; label: string }[] = [
  { key: "role", label: "Role" },
  { key: "details", label: "Details" },
];

/**
 * A role, added or edited in the side drawer, in two parts. Every part stays
 * mounted, and Save sends them all.
 */
export const JourneyFormModal: React.FC<JourneyFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingJourney,
  onDelete,
}) => {
  const j = useJourneyForm({ isOpen, onClose, onSubmit, editingJourney });
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [part, setPart] = useState<Part>("role");
  const [deleting, setDeleting] = useState(false);
  const [startError, setStartError] = useState(false);

  // A new role, or another one, starts on Role.
  const openKey = isOpen ? (editingJourney?.$id ?? "new") : "";
  const [shownFor, setShownFor] = useState(openKey);
  if (openKey !== shownFor) {
    setShownFor(openKey);
    setPart("role");
    setStartError(false);
  }

  const name = editingJourney
    ? [editingJourney.role, editingJourney.company].filter(Boolean).join(", ")
    : "";

  const close = async () => {
    if (j.isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const remove = async () => {
    if (!editingJourney || !onDelete || deleting) return;
    const ok = await confirm({
      message: `Delete "${name}"?`,
      description: "It comes off the About page.",
      confirmLabel: "Delete role",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete(editingJourney.$id);
      toast.success(`Deleted "${name}".`);
      onClose();
    } catch {
      toast.error("Couldn't delete the role. Try again.");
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
  // A period the fields can't read (kept as it was) needs no year.
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    if (!j.form.startYear && !editingJourney?.period) {
      ev.preventDefault();
      setStartError(true);
      setPart("role");
      const form = ev.currentTarget;
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[data-field="start-year"] [role="combobox"]')?.focus(),
      );
      return;
    }
    void j.handleSubmit(ev);
  };

  const title = editingJourney ? "Edit role" : "New role";
  const fieldProps = { form: j.form, updateForm: j.updateForm, theme, idp };

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      size="wide"
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuBriefcase />
        </span>
      }
      title={title}
      subtitle={editingJourney ? name : "Add it, then save"}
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
            aria-disabled={j.loading || undefined}
            aria-busy={j.loading || undefined}
            onClick={(ev) => {
              if (j.loading) ev.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {j.loading ? "Saving…" : editingJourney ? "Save changes" : "Add role"}
          </button>
          {editingJourney && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete role"}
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
          id={`${idp}-role`}
          data-part="role"
          className="lp-dsec"
          hidden={part !== "role"}
          aria-label="Role"
        >
          <RoleFields {...fieldProps} startError={startError && !j.form.startYear} />
        </section>
        <section
          id={`${idp}-details`}
          data-part="details"
          className="lp-dsec"
          hidden={part !== "details"}
          aria-label="Details"
        >
          <DetailsFields
            {...fieldProps}
            achievementInput={j.achievementInput}
            setAchievementInput={j.setAchievementInput}
            addAchievement={j.addAchievement}
            removeAchievement={j.removeAchievement}
          />
        </section>
      </form>
    </DetailDrawer>
  );
};
