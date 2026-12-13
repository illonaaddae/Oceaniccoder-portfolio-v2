import React, { useId, useState } from "react";
import { LuCode, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { SkillFields } from "./SkillForm/Fields";
import { useSkillForm } from "./SkillForm/useSkillForm";
import type { SkillFormModalProps } from "./SkillForm/types";
import "../tabs/Skills/skills.css";

/** A skill, added or edited in the side drawer. */
export const SkillFormModal: React.FC<SkillFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingSkill,
  onDelete,
}) => {
  const s = useSkillForm({ isOpen, editingSkill, onSubmit, onClose });
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [deleting, setDeleting] = useState(false);

  const close = async () => {
    if (s.isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const remove = async () => {
    if (!editingSkill || !onDelete || deleting) return;
    const ok = await confirm({
      message: `Delete "${editingSkill.name}"?`,
      description: "It comes off the About page.",
      confirmLabel: "Delete skill",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete(editingSkill.$id);
      toast.success(`Deleted "${editingSkill.name}".`);
      onClose();
    } catch {
      toast.error("Couldn't delete the skill. Try again.");
    } finally {
      setDeleting(false);
    }
  };

  const title = editingSkill ? "Edit skill" : "New skill";

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuCode />
        </span>
      }
      title={title}
      subtitle={editingSkill ? editingSkill.name : "Add it, then save"}
      footer={
        <>
          <button
            type="submit"
            form={formId}
            className="rd-btn rd-btn-primary cw-btn"
            aria-disabled={s.loading || undefined}
            aria-busy={s.loading || undefined}
            onClick={(e) => {
              if (s.loading) e.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {s.loading ? "Saving…" : editingSkill ? "Save changes" : "Add skill"}
          </button>
          {editingSkill && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete skill"}
            </button>
          )}
        </>
      }
    >
      <form id={formId} onSubmit={s.handleSubmit} className="lp-dform" aria-label={title}>
        <section className="lp-dsec" aria-label="Skill">
          <SkillFields
            form={s.form}
            setForm={s.setForm}
            theme={theme}
            idp={idp}
            groupError={s.groupError}
            clearGroupError={() => s.setGroupError(false)}
          />
        </section>
      </form>
    </DetailDrawer>
  );
};
