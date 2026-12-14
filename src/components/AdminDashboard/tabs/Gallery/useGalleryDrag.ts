import { useState } from "react";

/** Drag a card onto another to move it there. Arrow buttons do the same from the keyboard. */
export function useGalleryDrag(move: (from: number, to: number) => Promise<boolean>) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const end = () => {
    setDragFrom(null);
    setDragOver(null);
  };

  return {
    dragFrom,
    dragOver,
    cardProps: (index: number) => ({
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.effectAllowed = "move";
        setDragFrom(index);
      },
      onDragEnd: end,
      onDragOver: (e: React.DragEvent) => {
        if (dragFrom === null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragOver(index);
      },
      onDragLeave: () => setDragOver((o) => (o === index ? null : o)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const from = dragFrom;
        end();
        if (from !== null) void move(from, index);
      },
    }),
  };
}
