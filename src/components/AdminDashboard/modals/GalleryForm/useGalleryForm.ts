import { useEffect, useRef, useState } from "react";
import type { GalleryImage } from "@/types";
import type { GalleryFormState, GalleryFormModalProps } from "./types";

const DEFAULT_FORM: GalleryFormState = {
  src: "",
  alt: "",
  caption: "",
  order: 0,
  isPublic: true,
};

export function useGalleryForm(
  isOpen: boolean,
  editingImage: GalleryImage | null | undefined,
  totalImages: number,
  onSubmit: GalleryFormModalProps["onSubmit"],
) {
  const [form, setForm] = useState<GalleryFormState>(DEFAULT_FORM);
  const [loading, setLoading] = useState(false);
  // What the drawer opened with, to tell whether closing would lose anything.
  const opened = useRef<GalleryFormState>(DEFAULT_FORM);

  useEffect(() => {
    const next = editingImage
      ? {
          src: editingImage.src || "",
          alt: editingImage.alt || "",
          caption: editingImage.caption || "",
          order: editingImage.order ?? 0,
          isPublic: editingImage.isPublic ?? true,
        }
      : { ...DEFAULT_FORM, order: totalImages };
    opened.current = next;
    setForm(next);
    // Only a new opening refills the form: a data refetch while it's open
    // (a new image object, a new count) must not wipe what's typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the image's id and opening
  }, [editingImage?.$id, isOpen]);

  const set = <K extends keyof GalleryFormState>(key: K, value: GalleryFormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const isDirty = () => JSON.stringify(form) !== JSON.stringify(opened.current);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      // The submit handler toasts the result and closes the drawer on success.
      await onSubmit({ ...form, alt: form.alt.trim(), caption: form.caption.trim() });
    } catch {
      // It said what went wrong; the drawer stays open with the edits.
    } finally {
      setLoading(false);
    }
  };

  return { form, set, loading, handleSubmit, isDirty };
}
