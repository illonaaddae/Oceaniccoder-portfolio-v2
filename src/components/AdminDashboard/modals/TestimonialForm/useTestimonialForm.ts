import { useEffect, useRef, useState } from "react";
import type { Testimonial } from "@/types";
import type { TestimonialFormState, TestimonialFormModalProps } from "./types";

const DEFAULT_FORM: TestimonialFormState = {
  name: "",
  role: "",
  company: "",
  content: "",
  image: "",
  rating: 5,
  featured: false,
  order: 0,
};

const fromTestimonial = (t?: Testimonial | null): TestimonialFormState =>
  t
    ? {
        name: t.name || "",
        role: t.role || "",
        company: t.company || "",
        content: t.content || "",
        image: t.image || "",
        rating: t.rating || 5,
        featured: t.featured || false,
        order: t.order || 0,
      }
    : DEFAULT_FORM;

/** The testimonial drawer's form: what was opened, what changed, and saving. */
export function useTestimonialForm({
  isOpen,
  onClose,
  onSubmit,
  editingTestimonial,
}: Pick<TestimonialFormModalProps, "isOpen" | "onClose" | "onSubmit" | "editingTestimonial">) {
  const [form, setForm] = useState<TestimonialFormState>(DEFAULT_FORM);
  const [loading, setLoading] = useState(false);
  const opened = useRef<TestimonialFormState>(DEFAULT_FORM);

  useEffect(() => {
    if (!isOpen) return;
    const start = fromTestimonial(editingTestimonial);
    opened.current = start;
    setForm(start);
  }, [editingTestimonial, isOpen]);

  const isDirty = () => JSON.stringify(form) !== JSON.stringify(opened.current);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      await onSubmit({ ...form, name: form.name.trim(), role: form.role.trim() });
      opened.current = form;
      onClose();
    } catch {
      // The save said why in a toast; the drawer keeps what was typed.
    } finally {
      setLoading(false);
    }
  };

  return { form, setForm, loading, handleSubmit, isDirty };
}
