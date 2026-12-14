import { useEffect, useRef, useState } from "react";
import type { Skill } from "@/types";
import type { SkillFormState } from "./types";

interface UseSkillFormOptions {
  isOpen: boolean;
  editingSkill?: Skill | null;
  onSubmit: (skill: Omit<Skill, "$id" | "$createdAt">) => Promise<void>;
  onClose: () => void;
}

const DEFAULT_FORM: SkillFormState = {
  name: "",
  percentage: 80,
  category: "",
  icon: "",
};

export function useSkillForm({ isOpen, editingSkill, onSubmit, onClose }: UseSkillFormOptions) {
  const [form, setForm] = useState<SkillFormState>(DEFAULT_FORM);
  const [loading, setLoading] = useState(false);
  // The group is a custom dropdown, not a native control: its error is ours.
  const [groupError, setGroupError] = useState(false);
  const opened = useRef<SkillFormState>(DEFAULT_FORM);

  useEffect(() => {
    const next = editingSkill
      ? {
          name: editingSkill.name || "",
          percentage: editingSkill.percentage ?? 80,
          category: editingSkill.category || "",
          icon: editingSkill.icon || "",
        }
      : DEFAULT_FORM;
    opened.current = next;
    setForm(next);
    setGroupError(false);
  }, [editingSkill, isOpen]);

  /** Whether closing now would lose something. */
  const isDirty = () => JSON.stringify(form) !== JSON.stringify(opened.current);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!form.category.trim()) {
      setGroupError(true);
      return;
    }
    if (!form.name.trim()) return;
    setLoading(true);
    try {
      await onSubmit({ ...form, name: form.name.trim() });
      onClose();
    } catch {
      // The save said what went wrong (a toast); the drawer stays open with
      // the edits, so nothing typed is lost.
    } finally {
      setLoading(false);
    }
  };

  return { form, setForm, loading, handleSubmit, isDirty, groupError, setGroupError };
}
