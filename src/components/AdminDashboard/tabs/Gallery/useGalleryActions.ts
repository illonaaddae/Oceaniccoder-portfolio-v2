import { useState } from "react";
import type { GalleryImage } from "@/types";

interface Params {
  sorted: GalleryImage[];
  onUpdateOrder?: (id: string, newOrder: number) => Promise<void>;
  onToggleVisibility?: (id: string, isPublic: boolean) => Promise<void>;
  toast: { success: (msg: string) => void; error: (msg: string) => void };
}

export const imageName = (image: GalleryImage) => image.alt?.trim() || "Untitled image";

/**
 * Moving and hiding gallery images. A move renumbers the whole list 0, 1, 2…
 * so images that share an order number still change places.
 */
export function useGalleryActions({ sorted, onUpdateOrder, onToggleVisibility, toast }: Params) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const move = async (from: number, to: number) => {
    if (!onUpdateOrder || busyId || from === to || to < 0 || to >= sorted.length) return false;
    const image = sorted[from];
    const next = [...sorted];
    next.splice(from, 1);
    next.splice(to, 0, image);
    setBusyId(image.$id);
    try {
      await Promise.all(
        next.map((item, i) => (item.order !== i ? onUpdateOrder(item.$id, i) : undefined)),
      );
      toast.success(`Moved ${imageName(image)} to position ${to + 1}`);
      return true;
    } catch {
      toast.error("Couldn't move the image. Try again.");
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const toggle = async (image: GalleryImage) => {
    if (!onToggleVisibility || busyId) return;
    const show = image.isPublic === false;
    setBusyId(image.$id);
    try {
      await onToggleVisibility(image.$id, show);
      toast.success(show ? `${imageName(image)} is on the site` : `${imageName(image)} is hidden`);
    } catch {
      toast.error("Couldn't change that. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  return { busyId, move, toggle };
}
