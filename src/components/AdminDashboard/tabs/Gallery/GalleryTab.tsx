import { LuImage, LuPlus } from "react-icons/lu";
import type { GalleryImage } from "@/types";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/common/Pagination";
import { useDash } from "../../shell/DashContext";
import { useGalleryActions } from "./useGalleryActions";
import { useGalleryDrag } from "./useGalleryDrag";
import { GalleryCard, cardButtonId } from "./GalleryCard";
import "./gallery.css";

const PAGE_SIZE = 12;

interface GalleryTabProps {
  theme: "light" | "dark";
  loading: boolean;
  gallery: GalleryImage[];
  /** Kept for callers; deleting is in the image's drawer now. */
  onDelete?: (id: string) => Promise<void>;
  onEdit?: (image: GalleryImage) => void;
  onShowForm?: () => void;
  onUpdateOrder?: (id: string, newOrder: number) => Promise<void>;
  onToggleVisibility?: (id: string, isPublic: boolean) => Promise<void>;
  isReadOnly?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const GalleryTab: React.FC<GalleryTabProps> = ({
  theme,
  loading,
  gallery,
  onEdit,
  onShowForm,
  onUpdateOrder,
  onToggleVisibility,
  isReadOnly = false,
}) => {
  const { toast } = useDash();
  const sorted = [...gallery].sort((a, b) => (a.order || 0) - (b.order || 0));
  const { page, setPage, pageItems, totalItems } = usePagination(sorted, PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;
  const { busyId, move, toggle } = useGalleryActions({
    sorted,
    onUpdateOrder,
    onToggleVisibility,
    toast,
  });
  const moveTo = async (from: number, to: number) => {
    const id = sorted[from]?.$id;
    const moved = await move(from, to);
    if (moved && id) {
      // The card may now sit on another page; follow it and keep focus on it.
      setPage(Math.floor(to / PAGE_SIZE) + 1);
      // The new page renders a frame or two later; try for a few frames.
      const target = cardButtonId(id, to < from ? "prev" : "next");
      const focusCard = (tries: number) => {
        const el = document.getElementById(target);
        if (el) el.focus();
        else if (tries > 0) requestAnimationFrame(() => focusCard(tries - 1));
      };
      requestAnimationFrame(() => focusCard(10));
    }
    return moved;
  };
  const { dragFrom, dragOver, cardProps } = useGalleryDrag(moveTo);
  const firstLoad = loading && gallery.length === 0;
  const hidden = gallery.filter((g) => g.isPublic === false).length;
  const canAdd = !isReadOnly && onShowForm;

  return (
    <div className="cw lp gl">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Gallery</h1>
          <p className="cw-lede">
            {firstLoad
              ? "Loading images…"
              : `${plural(gallery.length, "image", "images")}${hidden ? `, ${hidden} hidden` : ""}`}
          </p>
        </div>
        {canAdd && (
          <div className="cw-head-actions">
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> New image
            </button>
          </div>
        )}
      </header>

      {firstLoad ? (
        <ul className="gl-grid" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <li key={i} className="gl-card gl-skel" />
          ))}
        </ul>
      ) : sorted.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuImage />
          </span>
          <p className="cw-empty-title">No images yet</p>
          {canAdd && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              aria-haspopup="dialog"
              onClick={onShowForm}
            >
              <LuPlus aria-hidden="true" /> Add your first image
            </button>
          )}
        </div>
      ) : (
        <>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul
            role="list"
            id="gl-grid"
            tabIndex={-1}
            className="gl-grid"
            aria-label="Gallery images, in site order"
          >
            {pageItems.map((image, i) => {
              const index = offset + i;
              return (
                <GalleryCard
                  key={image.$id}
                  image={image}
                  index={index}
                  total={sorted.length}
                  isReadOnly={isReadOnly || !onUpdateOrder}
                  busy={busyId === image.$id}
                  dragging={dragFrom === index}
                  dropTarget={dragOver === index && dragFrom !== index}
                  drag={cardProps(index)}
                  onEdit={isReadOnly ? undefined : onEdit}
                  onMove={(to) => void moveTo(index, to)}
                  onToggle={() => void toggle(image)}
                />
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}
    </div>
  );
};
