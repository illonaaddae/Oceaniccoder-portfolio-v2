import React, { useId, useState } from "react";
import { LuAward, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { TagListInput } from "./ProjectForm/TagListInput";
import type { CertificationFormModalProps } from "./CertificationForm/types";
import { useCertificationForm } from "./CertificationForm/useCertificationForm";
import { DetailsFields, LinksFileFields } from "./CertificationForm/Fields";
import "../tabs/Certifications/certifications.css";

type Part = "details" | "links";
const PARTS: { key: Part; label: string }[] = [
  { key: "details", label: "Details" },
  { key: "links", label: "Links and file" },
];

/**
 * A certification, added or edited in the side drawer, in two parts. Every
 * part stays mounted, and Save sends them all.
 */
export const CertificationFormModal: React.FC<CertificationFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingCertification,
  onDelete,
}) => {
  const c = useCertificationForm(editingCertification, isOpen, onSubmit, onClose);
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [part, setPart] = useState<Part>("details");
  const [deleting, setDeleting] = useState(false);

  // A new certificate, or another one, starts on Details.
  const openKey = isOpen ? (editingCertification?.$id ?? "new") : "";
  const [shownFor, setShownFor] = useState(openKey);
  if (openKey !== shownFor) {
    setShownFor(openKey);
    setPart("details");
  }

  const fieldProps = {
    form: c.form,
    updateForm: c.updateForm,
    theme,
    idp,
    previewStatus: c.previewStatus,
  };

  const close = async () => {
    if (c.isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const remove = async () => {
    if (!editingCertification || !onDelete || deleting) return;
    setDeleting(true);
    try {
      await onDelete(editingCertification.$id);
      toast.success(`Deleted "${editingCertification.title}".`);
      onClose();
    } catch (e) {
      // Cancelling the confirm is not a failure.
      if (!(e instanceof Error && e.message === "cancelled")) {
        toast.error("Couldn't delete the certification. Try again.");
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

  const title = editingCertification ? "Edit certification" : "New certification";

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      size="wide"
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuAward />
        </span>
      }
      title={title}
      subtitle={editingCertification ? editingCertification.title : "Add it, then save"}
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
            aria-disabled={c.loading || undefined}
            aria-busy={c.loading || undefined}
            onClick={(e) => {
              if (c.loading) e.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {c.loading ? "Saving…" : editingCertification ? "Save changes" : "Add certification"}
          </button>
          {editingCertification && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete certification"}
            </button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={c.handleSubmit}
        onInvalidCapture={onInvalid}
        className="lp-dform"
        aria-label={title}
      >
        <section
          id={`${idp}-details`}
          data-part="details"
          className="lp-dsec"
          hidden={part !== "details"}
          aria-label="Details"
        >
          <DetailsFields {...fieldProps} />
          <TagListInput
            items={c.form.skills}
            inputValue={c.newSkill}
            onInputChange={c.setNewSkill}
            onAdd={c.handleAddSkill}
            onRemove={c.handleRemoveSkill}
            label="Skills it covers"
            placeholder="Add one and press Enter, like Python"
          />
        </section>
        <section
          id={`${idp}-links`}
          data-part="links"
          className="lp-dsec"
          hidden={part !== "links"}
          aria-label="Links and file"
        >
          <LinksFileFields {...fieldProps} />
        </section>
      </form>
    </DetailDrawer>
  );
};
