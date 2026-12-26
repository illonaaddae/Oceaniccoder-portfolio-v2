import { useId, useRef, useState } from "react";
import { LuCheck, LuLayoutList, LuPlus, LuSquareStack } from "react-icons/lu";
import { newId, type LinkItem, type LinksPage } from "@/redesign/links/model";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirmOrNative } from "../../ConfirmContext";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { Counter, refocusMove } from "./controls";
import { ItemDrawer } from "./ItemDrawer";
import { BlockRow, ItemsSection } from "./SectionRows";
import {
  LIMITS,
  allIds,
  canDeleteSection,
  putItem,
  putSection,
  removeItem,
  removeSection,
  type ItemSection,
} from "./pageEdits";
import type { LinksPageState } from "./useLinksPage";

const LAYOUTS: { value: "cards" | "list"; label: string }[] = [
  { value: "cards", label: "Cards" },
  { value: "list", label: "List" },
];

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
