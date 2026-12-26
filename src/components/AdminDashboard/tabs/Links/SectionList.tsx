import { useId, useRef, useState } from "react";
import { LuCheck, LuLayoutList, LuPencil, LuPlus, LuSquareStack, LuTrash2 } from "react-icons/lu";
import { newId, type LinkItem, type LinkSection, type LinksPage } from "@/redesign/links/model";
import { LinkGlyph } from "@/redesign/links/linkIcons";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirmOrNative } from "../../ConfirmContext";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { Counter, MoveButtons, Switch, refocusMove } from "./controls";
import { ItemDrawer } from "./ItemDrawer";
import {
  LIMITS,
  allIds,
  canDeleteSection,
  destinationOf,
  moveItem,
  moveSection,
  putItem,
  putSection,
  removeItem,
  removeSection,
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

const LAYOUTS: { value: "cards" | "list"; label: string }[] = [
  { value: "cards", label: "Cards" },
  { value: "list", label: "List" },
];

const tapsLine = (n: number | undefined) =>
  n === undefined ? "" : ` · ${n} ${n === 1 ? "tap" : "taps"} in 30 days`;

interface Props {
  state: LinksPageState;
  page: LinksPage;
  theme: "light" | "dark";
  /** Taps per item id over 30 days; null while loading or unavailable. */
  taps: Record<string, number> | null;
}

/** The page's sections in order, each with its items, and the drawers that edit them. */
export function SectionList({ state, page, theme, taps }: Props) {
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const [itemEdit, setItemEdit] = useState<{ sectionId: string; item: LinkItem | null } | null>(
    null,
  );
  const [sectionEdit, setSectionEdit] = useState<{ section: ItemSection | null } | null>(null);

  const move = (key: string, dir: -1 | 1, fn: (p: LinksPage) => LinksPage) => {
    state.update(fn);
    refocusMove(key, dir);
  };

  const remove = async (section: ItemSection, item: LinkItem) => {
    const ok = await confirm({
      message: `Delete ${item.title}?`,
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    state.update((p) => removeItem(p, section.id, item.id));
    toast.success(`Deleted ${item.title}. Save to update your page.`);
    // Its row is gone: focus goes to the section's Add a link.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-add-link="${section.id}"]`)?.focus(),
    );
  };

  const removeWhole = async (section: ItemSection) => {
    const n = section.items.length;
    const ok = await confirm({
      message: `Delete the ${section.title} section?`,
      description: n ? `Its ${n} ${n === 1 ? "link goes" : "links go"} with it.` : undefined,
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    state.update((p) => removeSection(p, section.id));
    toast.success(`Deleted ${section.title}. Save to update your page.`);
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-add-section]")?.focus());
  };

  const last = page.sections.length - 1;
  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol role="list" className="lt-sections" aria-label="Sections, in page order">
        {page.sections.map((s, i) => (
          <li key={s.id} className="lt-section" data-hidden={!s.visible || undefined}>
            {s.kind === "block" ? (
              <BlockRow section={s} first={i === 0} last={i === last} onMove={move} state={state} />
            ) : (
              <ItemsSection
                section={s}
                first={i === 0}
                last={i === last}
                taps={taps}
                featuredId={page.featuredId}
                state={state}
                onMove={move}
                onEdit={() => setSectionEdit({ section: s })}
                onAdd={() => setItemEdit({ sectionId: s.id, item: null })}
                onEditItem={(item) => setItemEdit({ sectionId: s.id, item })}
                onDeleteItem={(item) => void remove(s, item)}
                onDelete={canDeleteSection(s) ? () => void removeWhole(s) : undefined}
              />
            )}
          </li>
        ))}
      </ol>
      {page.sections.length < LIMITS.sections && (
        <button
          type="button"
          className="rd-btn rd-btn-secondary cw-btn lt-add-section"
          data-add-section
          aria-haspopup="dialog"
          onClick={() => setSectionEdit({ section: null })}
        >
          <LuPlus aria-hidden="true" /> Add a section
        </button>
      )}

      <ItemDrawer
        open={!!itemEdit}
        item={itemEdit?.item ?? null}
        theme={theme}
        takenIds={allIds(page)}
        onClose={() => setItemEdit(null)}
        onSave={(item) => {
          const sectionId = itemEdit!.sectionId;
          state.update((p) => putItem(p, sectionId, item));
          setItemEdit(null);
        }}
      />
      <SectionDrawer
        open={!!sectionEdit}
        section={sectionEdit?.section ?? null}
        theme={theme}
        takenIds={allIds(page)}
        onClose={() => setSectionEdit(null)}
        onSave={(section) => {
          state.update((p) => putSection(p, section));
          setSectionEdit(null);
        }}
      />
    </>
  );
}

type Move = (key: string, dir: -1 | 1, fn: (p: LinksPage) => LinksPage) => void;

function BlockRow({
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

function ItemsSection({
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

function ItemRow({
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

/** A section's title and layout: adds one, or renames one and changes its layout. */
function SectionDrawer({
  open,
  section,
  theme,
  takenIds,
  onSave,
  onClose,
}: {
  open: boolean;
  section: ItemSection | null;
  theme: "light" | "dark";
  takenIds: Set<string>;
  onSave: (section: Pick<ItemSection, "id" | "title" | "layout">) => void;
  onClose: () => void;
}) {
  const formId = useId();
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      theme={theme}
      lead={
        <span className="qw-chip" aria-hidden="true">
          <LuSquareStack />
        </span>
      }
      title={section ? `Edit ${section.title}` : "Add a section"}
      footer={
        <button type="submit" form={formId} className="rd-btn rd-btn-primary cw-btn">
          <LuCheck aria-hidden="true" /> Done
        </button>
      }
    >
      {open && (
        <SectionForm
          key={section?.id ?? "new"}
          id={formId}
          section={section}
          theme={theme}
          takenIds={takenIds}
          onSave={onSave}
        />
      )}
    </DetailDrawer>
  );
}

function SectionForm({
  id,
  section,
  theme,
  takenIds,
  onSave,
}: {
  id: string;
  section: ItemSection | null;
  theme: "light" | "dark";
  takenIds: Set<string>;
  onSave: (section: Pick<ItemSection, "id" | "title" | "layout">) => void;
}) {
  const idp = useId();
  const [title, setTitle] = useState(section?.title ?? "");
  const [layout, setLayout] = useState<"cards" | "list">(section?.layout ?? "cards");
  const [tried, setTried] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const showError = tried && !title.trim();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // The drawer is a portal inside the tab's own form: keep this submit to itself.
    e.stopPropagation();
    if (!title.trim()) {
      setTried(true);
      titleRef.current?.focus();
      return;
    }
    onSave({ id: section?.id ?? newId(title, takenIds), title: title.trim(), layout });
  };

  return (
    <form id={id} className="lp-dform" noValidate onSubmit={submit}>
      <div className="lp-dsec">
        <div className="lp-form-field">
          <div className="lp-label-row">
            <label htmlFor={`${idp}-title`} className="lp-label">
              Title
            </label>
            <Counter id={`${idp}-n`} n={title.length} max={LIMITS.title} />
          </div>
          <input
            ref={titleRef}
            id={`${idp}-title`}
            className="dash-field"
            value={title}
            maxLength={LIMITS.title}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={showError || undefined}
            aria-describedby={`${idp}-n${showError ? ` ${idp}-err` : ""}`}
          />
          {showError && (
            <p id={`${idp}-err`} className="lp-field-error">
              Give the section a title.
            </p>
          )}
        </div>
        <div className="lp-form-field">
          <span id={`${idp}-layout`} className="lp-label">
            Layout
          </span>
          <CustomSelect
            value={layout}
            onChange={(v) => setLayout(v as "cards" | "list")}
            options={LAYOUTS.map((l) => ({
              ...l,
              icon: l.value === "list" ? <LuLayoutList /> : <LuSquareStack />,
            }))}
            theme={theme}
            labelId={`${idp}-layout`}
          />
        </div>
      </div>
    </form>
  );
}
