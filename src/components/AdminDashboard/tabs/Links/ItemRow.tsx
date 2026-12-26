import { useId } from "react";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import type { LinkItem } from "@/redesign/links/model";
import { LinkGlyph } from "@/redesign/links/linkIcons";
import { MoveButtons, Switch } from "./controls";
import { destinationOf } from "./pageEdits";

const tapsLine = (n: number | undefined) =>
  n === undefined ? "" : ` · ${n} ${n === 1 ? "tap" : "taps"} in 30 days`;

/** One link in a section: its icon, where it goes, its taps, and its controls. */
export function ItemRow({
  item,
  first,
  last,
  featured,
  taps,
  onVisible,
  onMove,
  onEdit,
  onDelete,
}: {
  item: LinkItem;
  first: boolean;
  last: boolean;
  featured: boolean;
  taps: number | undefined;
  onVisible: (on: boolean) => void;
  onMove: (dir: -1 | 1) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const id = useId();
  return (
    <li className="lt-row lt-item" aria-labelledby={id} data-hidden={!item.visible || undefined}>
      <span className="lt-item-icon" aria-hidden="true">
        {item.imageUrl ? <img src={item.imageUrl} alt="" /> : <LinkGlyph name={item.icon} />}
      </span>
      <span className="lt-row-text">
        <span id={id} className="lt-row-title">
          {item.title}
        </span>
        <span className="cw-meta">
          {!item.visible && "Hidden · "}
          {featured && "Big dark card · "}
          {destinationOf(item.url)}
          {tapsLine(taps)}
        </span>
      </span>
      <span className="lt-row-actions">
        <Switch label={`Show ${item.title}`} checked={item.visible} onChange={onVisible} />
        <MoveButtons
          name={item.title}
          moveKey={`i:${item.id}`}
          first={first}
          last={last}
          onMove={onMove}
        />
        <button
          type="button"
          className="lt-icon-btn"
          aria-label={`Edit ${item.title}`}
          aria-haspopup="dialog"
          onClick={onEdit}
        >
          <LuPencil aria-hidden="true" />
        </button>
        <button
          type="button"
          className="lt-icon-btn lt-danger"
          aria-label={`Delete ${item.title}`}
          onClick={onDelete}
        >
          <LuTrash2 aria-hidden="true" />
        </button>
      </span>
    </li>
  );
}
