import { useEffect, useRef, useState } from "react";
import type { Education } from "@/types";
import type { EducationFormState } from "./types";
import { toForm, toSave } from "./utils";

interface Options {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (edu: Omit<Education, "$id">) => Promise<void>;
  editingEducation?: Education | null;
}

export function useEducationForm({ isOpen, onClose, onSubmit, editingEducation }: Options) {
  const [form, setForm] = useState<EducationFormState>(() => toForm(editingEducation));
  const [loading, setLoading] = useState(false);
  const opened = useRef<EducationFormState>(form);

  useEffect(() => {
    const next = toForm(editingEducation);
    opened.current = next;
    setForm(next);
  }, [editingEducation, isOpen]);

  const updateForm = (updates: Partial<EducationFormState>) =>
    setForm((prev) => ({ ...prev, ...updates }));

  /** Whether closing now would lose something. */
  const isDirty = () => JSON.stringify(form) !== JSON.stringify(opened.current);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      await onSubmit(toSave(form, editingEducation));
      onClose();
    } catch {
      // The save said what went wrong (a toast); the drawer stays open with
      // the edits, so nothing typed is lost.
    } finally {
      setLoading(false);
    }
  };

  return { form, updateForm, loading, isDirty, handleSubmit };
}
