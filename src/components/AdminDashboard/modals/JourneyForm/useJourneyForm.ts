import { useEffect, useRef, useState } from "react";
import type { Journey } from "@/types";
import type { JourneyFormState } from "./types";
import { toForm, toSave } from "./utils";

interface Options {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (item: Omit<Journey, "$id">) => Promise<void>;
  editingJourney?: Journey | null;
}

export function useJourneyForm({ isOpen, onClose, onSubmit, editingJourney }: Options) {
  const [form, setForm] = useState<JourneyFormState>(() => toForm(editingJourney));
  const [achievementInput, setAchievementInput] = useState("");
  const [loading, setLoading] = useState(false);
  const opened = useRef<JourneyFormState>(form);

  useEffect(() => {
    const next = toForm(editingJourney);
    opened.current = next;
    setForm(next);
    setAchievementInput("");
  }, [editingJourney, isOpen]);

  const updateForm = (updates: Partial<JourneyFormState>) =>
    setForm((prev) => ({ ...prev, ...updates }));

  const addAchievement = () => {
    const text = achievementInput.trim();
    if (!text) return;
    setForm((prev) =>
      prev.achievements.includes(text)
        ? prev
        : { ...prev, achievements: [...prev.achievements, text] },
    );
    setAchievementInput("");
  };

  const removeAchievement = (text: string) =>
    setForm((prev) => ({ ...prev, achievements: prev.achievements.filter((a) => a !== text) }));

  /** Whether closing now would lose something, a half-typed achievement included. */
  const isDirty = () =>
    achievementInput.trim() !== "" || JSON.stringify(form) !== JSON.stringify(opened.current);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      // A typed achievement not yet added still counts.
      const typed = achievementInput.trim();
      const final =
        typed && !form.achievements.includes(typed)
          ? { ...form, achievements: [...form.achievements, typed] }
          : form;
      await onSubmit(toSave(final, editingJourney));
      onClose();
    } catch {
      // The save said what went wrong (a toast); the drawer stays open with
      // the edits, so nothing typed is lost.
    } finally {
      setLoading(false);
    }
  };

  return {
    form,
    updateForm,
    achievementInput,
    setAchievementInput,
    addAchievement,
    removeAchievement,
    loading,
    isDirty,
    handleSubmit,
  };
}
