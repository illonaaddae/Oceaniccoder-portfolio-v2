import { useState } from "react";
import {
  LuArrowLeft,
  LuArrowRight,
  LuEye,
  LuEyeOff,
  LuGripVertical,
  LuImageOff,
} from "react-icons/lu";
import type { GalleryImage } from "@/types";
import { imageName } from "./useGalleryActions";

interface Props {
  image: GalleryImage;
  index: number;
  total: number;
  isReadOnly: boolean;
  busy: boolean;
  dragging: boolean;
  dropTarget: boolean;
  /** Drag handlers for the card, when it can be moved. */
  drag?: React.HTMLAttributes<HTMLLIElement> & { draggable: boolean };
  onEdit?: (image: GalleryImage) => void;
  onMove: (to: number) => void;
  onToggle: () => void;
}

export const cardButtonId = (id: string, part: "prev" | "next" | "vis" | "open") =>
  `gl-${id}-${part}`;

/** One gallery image: the picture, its alt text and caption, and its controls. */
export function GalleryCard({
  image,
  index,
  total,
  isReadOnly,
  busy,
  dragging,
  dropTarget,
  drag,
  onEdit,
  onMove,
  onToggle,
}: Props) {
  const [broken, setBroken] = useState(false);
  const name = imageName(image);
  const hidden = image.isPublic === false;
  return (
    <li
      className="gl-card"
      data-hidden={hidden || undefined}
      data-dragging={dragging || undefined}
      data-drop={dropTarget || undefined}
      aria-busy={busy || undefined}
      {...(isReadOnly ? {} : drag)}
    >
      <div className="gl-media">
        {broken || !image.src ? (
          <span className="gl-broken">
            <LuImageOff aria-hidden="true" />
            <span>Image not found</span>
          </span>
        ) : (
          // The alt text is the card's title, so the picture itself is not read twice.
          <img
            src={image.src}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
          />
        )}
        {!isReadOnly && (
          <span className="gl-grip" aria-hidden="true" title="Drag to move">
            <LuGripVertical />
          </span>
        )}
      </div>
      <div className="gl-body">
        <h2 className="gl-title">
          {onEdit && !isReadOnly ? (
            <button
              id={cardButtonId(image.$id, "open")}
              type="button"
              className="gl-open"
              aria-haspopup="dialog"
              onClick={() => onEdit(image)}
            >
              {name}
            </button>
          ) : (
            name
          )}
        </h2>
        {image.caption && <p className="gl-caption">{image.caption}</p>}
        {!isReadOnly && (
          <span className="cw-status" data-tone={hidden ? "warn" : "ok"}>
            {hidden ? "Hidden" : "On the site"}
          </span>
        )}
      </div>
      {!isReadOnly && (
        <div className="gl-actions">
          <button
            id={cardButtonId(image.$id, "vis")}
            type="button"
            className="rd-btn rd-btn-secondary cw-btn gl-vis"
            aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
            aria-disabled={busy || undefined}
            onClick={() => !busy && onToggle()}
          >
            {hidden ? <LuEye aria-hidden="true" /> : <LuEyeOff aria-hidden="true" />}
            {hidden ? "Show" : "Hide"}
          </button>
          <span className="gl-move">
            <button
              id={cardButtonId(image.$id, "prev")}
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
              aria-label={`Move ${name} earlier`}
              aria-disabled={busy || index === 0 || undefined}
              onClick={() => !busy && index > 0 && onMove(index - 1)}
            >
              <LuArrowLeft aria-hidden="true" />
            </button>
            <button
              id={cardButtonId(image.$id, "next")}
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-icon-btn"
              aria-label={`Move ${name} later`}
              aria-disabled={busy || index === total - 1 || undefined}
              onClick={() => !busy && index < total - 1 && onMove(index + 1)}
            >
              <LuArrowRight aria-hidden="true" />
            </button>
          </span>
        </div>
      )}
    </li>
  );
}
