import { useId } from "react";
import { LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import type { LinkItem, LinkSection, LinksPage } from "@/redesign/links/model";
import { MoveButtons, Switch } from "./controls";
import { ItemRow } from "./ItemRow";
import {
  LIMITS,
  moveItem,
  moveSection,
  setItemVisible,
  setSectionVisible,
  type ItemSection,
} from "./pageEdits";
import type { LinksPageState } from "./useLinksPage";

/** What each built-in block shows; it has no items to edit. */
const BLOCKS: Record<"message" | "blog" | "website", string> = {
  blog: "Your newest blog post",
  website: "Your website, with 3 project pictures",
  message: "A form that sends to Messages",
};

export type Move = (key: string, dir: -1 | 1, fn: (p: LinksPage) => LinksPage) => void;

/** A built-in block (message, blog, website): shown or hidden, and moved. */
export function BlockRow({
  section,
  first,
  last,
  onMove,
  state,
}: {
  section: Extract<LinkSection, { kind: "block" }>;
  first: boolean;
  last: boolean;
  onMove: Move;
  state: LinksPageState;
}) {
  const id = useId();
  return (
    <div className="lt-row lt-block" role="group" aria-labelledby={id}>
      <span className="lt-row-text">
        <span id={id} className="lt-row-title">
          {section.title}
        </span>
        <span className="cw-meta">
          {!section.visible && "Hidden · "}
          {BLOCKS[section.block]}
        </span>
      </span>
      <span className="lt-row-actions">
        <Switch
          label={`Show ${section.title}`}
          checked={section.visible}
          onChange={(on) => state.update((p) => setSectionVisible(p, section.id, on))}
        />
        <MoveButtons
          name={section.title}
          moveKey={`s:${section.id}`}
          first={first}
          last={last}
          onMove={(dir) => onMove(`s:${section.id}`, dir, (p) => moveSection(p, section.id, dir))}
        />
      </span>
    </div>
  );
}

/** A section of links: its head row, its items, and Add a link. */
export function ItemsSection({
  section,
  first,
  last,
  taps,
  featuredId,
  state,
  onMove,
  onEdit,
  onAdd,
  onEditItem,
  onDeleteItem,
  onDelete,
}: {
  section: ItemSection;
  first: boolean;
  last: boolean;
  taps: Record<string, number> | null;
  featuredId: string | null;
  state: LinksPageState;
  onMove: Move;
  onEdit: () => void;
  onAdd: () => void;
  onEditItem: (item: LinkItem) => void;
  onDeleteItem: (item: LinkItem) => void;
  /** Only for sections she added; Socials and the blocks can only be hidden. */
  onDelete?: () => void;
}) {
  const headId = useId();
  const items = section.items;
  return (
    <section className="lt-group" aria-labelledby={headId}>
      <div className="lt-row lt-group-head">
        <span className="lt-row-text">
          <h3 id={headId} className="lt-row-title">
            {section.title}
          </h3>
          <span className="cw-meta">
            {!section.visible && "Hidden · "}
            {section.layout === "list" ? "List" : "Cards"} · {items.length}{" "}
            {items.length === 1 ? "link" : "links"}
          </span>
        </span>
        <span className="lt-row-actions">
          <Switch
            label={`Show ${section.title}`}
            checked={section.visible}
            onChange={(on) => state.update((p) => setSectionVisible(p, section.id, on))}
          />
          <MoveButtons
            name={section.title}
            moveKey={`s:${section.id}`}
            first={first}
            last={last}
            onMove={(dir) => onMove(`s:${section.id}`, dir, (p) => moveSection(p, section.id, dir))}
          />
          <button
            type="button"
            className="lt-icon-btn"
            aria-label={`Edit section ${section.title}`}
            aria-haspopup="dialog"
            onClick={onEdit}
          >
            <LuPencil aria-hidden="true" />
          </button>
          {onDelete && (
            <button
              type="button"
              className="lt-icon-btn lt-danger"
              aria-label={`Delete section ${section.title}`}
              onClick={onDelete}
            >
              <LuTrash2 aria-hidden="true" />
            </button>
          )}
        </span>
      </div>

      {items.length > 0 && (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ul role="list" className="lt-items" aria-label={`Links in ${section.title}`}>
          {items.map((item, i) => (
            <ItemRow
              key={item.id}
              item={item}
              first={i === 0}
              last={i === items.length - 1}
              featured={item.id === featuredId}
              taps={taps?.[item.id] ?? (taps ? 0 : undefined)}
              onVisible={(on) => state.update((p) => setItemVisible(p, section.id, item.id, on))}
              onMove={(dir) =>
                onMove(`i:${item.id}`, dir, (p) => moveItem(p, section.id, item.id, dir))
              }
              onEdit={() => onEditItem(item)}
              onDelete={() => onDeleteItem(item)}
            />
          ))}
        </ul>
      )}

      {items.length < LIMITS.items && (
        <button
          type="button"
          className="lt-add-link"
          data-add-link={section.id}
          aria-haspopup="dialog"
          onClick={onAdd}
        >
          <LuPlus aria-hidden="true" /> Add a link
        </button>
      )}
    </section>
  );
}
