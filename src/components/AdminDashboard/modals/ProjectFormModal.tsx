import React, { useId, useState } from "react";
import { LuFolderKanban, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import {
  BasicInfoFields,
  TagListInput,
  ImageYearFields,
  LinksFields,
  StatusFields,
  CaseStudyInfoFields,
  useProjectForm,
} from "./ProjectForm";
import type { ProjectFormModalProps } from "./ProjectForm";

type Part = "basics" | "links" | "story";
const PARTS: { key: Part; label: string }[] = [
  { key: "basics", label: "Basics" },
  { key: "links", label: "Links and media" },
  { key: "story", label: "Case study" },
];

/**
 * A project, added or edited in the side drawer. The form is long, so it shows
 * one part at a time; every part stays mounted, and Save sends them all.
 */
export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingProject,
  onDelete,
}) => {
  const p = useProjectForm(editingProject, isOpen, onSubmit, onClose);
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [part, setPart] = useState<Part>("basics");
  const [deleting, setDeleting] = useState(false);

  // A new project, or another one, starts on Basics.
  const openKey = isOpen ? (editingProject?.$id ?? "new") : "";
  const [shownFor, setShownFor] = useState(openKey);
  if (openKey !== shownFor) {
    setShownFor(openKey);
    setPart("basics");
  }

  const fieldProps = { form: p.form, setForm: p.setForm, theme, idp };

  const close = async () => {
    if (p.isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const remove = async () => {
    if (!editingProject || !onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(editingProject.$id);
      toast.success(`Deleted "${editingProject.title}".`);
      onClose();
    } catch (e) {
      // Cancelling the confirm is not a failure.
      if (!(e instanceof Error && e.message === "cancelled")) {
        toast.error("Couldn't delete the project. Try again.");
      }
    } finally {
      setDeleting(false);
    }
  };

  // A required field on a hidden part: show that part so the browser can point at it.
  const onInvalid = (e: React.FormEvent<HTMLFormElement>) => {
    const sec = (e.target as HTMLElement).closest<HTMLElement>("[data-part]");
    const want = sec?.dataset.part as Part | undefined;
    if (want && want !== part) setPart(want);
  };

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      size="wide"
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuFolderKanban />
        </span>
      }
      title={editingProject ? "Edit project" : "New project"}
      subtitle={editingProject ? editingProject.title : "Add it, then save"}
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
            aria-disabled={p.loading || undefined}
            aria-busy={p.loading || undefined}
            onClick={(e) => {
              if (p.loading) e.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {p.loading ? "Saving…" : editingProject ? "Save changes" : "Create project"}
          </button>
          {editingProject && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete project"}
            </button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={p.handleSubmit}
        onInvalidCapture={onInvalid}
        className="lp-dform"
        aria-label={editingProject ? "Edit project" : "New project"}
      >
        <section
          id={`${idp}-basics`}
          data-part="basics"
          className="lp-dsec"
          hidden={part !== "basics"}
          aria-label="Basics"
        >
          <BasicInfoFields {...fieldProps} />
          <StatusFields {...fieldProps} />
          <TagListInput
            items={p.form.technologies}
            inputValue={p.newTech}
            onInputChange={p.setNewTech}
            onAdd={() => p.addToList("technologies", p.newTech, p.setNewTech)}
            onRemove={(item) => p.removeFromList("technologies", item)}
            label="Technologies"
            placeholder="Add one and press Enter, like React"
          />
        </section>

        <section
          id={`${idp}-links`}
          data-part="links"
          className="lp-dsec"
          hidden={part !== "links"}
          aria-label="Links and media"
        >
          <ImageYearFields {...fieldProps} />
          <LinksFields {...fieldProps} />
          <TagListInput
            items={p.form.screenshots}
            inputValue={p.newScreenshot}
            onInputChange={p.setNewScreenshot}
            onAdd={() => p.addToList("screenshots", p.newScreenshot, p.setNewScreenshot)}
            onRemove={(url) => p.removeFromList("screenshots", url)}
            label="Screenshots (links)"
            placeholder="https://… and press Enter"
            inputType="url"
            getRemoveLabel={(url) => `screenshot ${url.split("/").pop() ?? ""}`}
          />
        </section>

        <section
          id={`${idp}-story`}
          data-part="story"
          className="lp-dsec"
          hidden={part !== "story"}
          aria-label="Case study"
        >
          <p className="lp-hint lp-span">Optional. It fills the project's case study page.</p>
          <CaseStudyInfoFields {...fieldProps} onGenerateSlug={p.generateSlug} />
          <TagListInput
            items={p.form.keyFeatures}
            inputValue={p.newFeature}
            onInputChange={p.setNewFeature}
            onAdd={() => p.addToList("keyFeatures", p.newFeature, p.setNewFeature)}
            onRemove={(f) => p.removeFromList("keyFeatures", f)}
            label="Key features"
            placeholder="Add one and press Enter"
            getRemoveLabel={(item) => `"${item}"`}
          />
        </section>
      </form>
    </DetailDrawer>
  );
};
