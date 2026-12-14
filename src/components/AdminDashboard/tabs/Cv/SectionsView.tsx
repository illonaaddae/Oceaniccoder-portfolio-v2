// Every CV section in CV order. Education, work experience, projects and
// certifications list site items and CV-only entries; awards, co-curricular
// activities and skills are lists in the profile (ProfileLists).
import { useContext, useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuPlus } from "react-icons/lu";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { cvApi } from "@/services/api/cv";
import type { CvSection } from "@/types/cv";
import { DISCARD, useConfirm } from "../../ConfirmContext";
import {
  Button,
  Card,
  FinanceThemeContext,
  FormError,
  strong,
  useFocusAfterRender,
} from "../Finance/ui";
import { Badge, ShowSwitch } from "./fields";
import { EntryEditor } from "./EntryEditor";
import { DraftPanel } from "./DraftPanel";
import { AutoTextButton } from "./AutoTextButton";
import { ProfileList } from "./ProfileLists";
import { SECTION_LABEL, TEXT_SECTIONS, moveId, sectionRows, type SectionRow } from "./cvItems";
import type { CvState } from "./useCv";

const domId = (id: string) => `cv-row-${id}`;

function detailOf(row: SectionRow): string {
  const v = row.values;
  const other = (value?: string) => (value !== row.name ? value : "");
  return [other(v.title), other(v.org), v.subtitle, v.issuer, v.period || v.date]
    .filter(Boolean)
    .join(" · ");
}

/** Under a row whose CV text the AI wrote by itself: what to do, and what it flagged. */
function AiTextNote({ warnings }: { warnings: string[] }) {
  return (
    <div className="cv-ai-note">
      <p>The AI wrote this from the project's page. Read it, then mark it as checked.</p>
      {warnings.length > 0 && (
        <>
          <p className="cv-ai-note-title">The AI flagged</p>
          <ul className="list-disc pl-5" style={strong}>
            {warnings.map((w, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <li key={i}>{w}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function EntryRow({
  row,
  index,
  ids,
  state,
}: {
  row: SectionRow;
  index: number;
  /** Every id of the section in CV order, for reorder. */
  ids: string[];
  state: CvState;
}) {
  const theme = useContext(FinanceThemeContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const focusLater = useFocusAfterRender();
  const confirm = useConfirm();
  // Unsaved typing in the drawer's editor and AI draft: closing asks first.
  const dirty = useRef({ editor: false, draft: false });
  // The editor takes focus before the drawer notes its opener, so the row
  // puts focus back on its own button.
  const close = () => {
    dirty.current = { editor: false, draft: false };
    setOpen(false);
    focusLater(() => openRef.current);
  };
  // After the editor's Save or Cancel only the draft can still hold edits.
  const requestClose = async (editorDone = false) => {
    const { editor, draft } = dirty.current;
    if ((draft || (editor && !editorDone)) && !(await confirm(DISCARD))) return;
    close();
  };
  const aiText = !row.orphan && row.entry?.approved?.by === "ai";
  const deletable = row.orphan || (row.entry !== null && row.entry.source === null);
  const nameId = `${domId(row.id)}-name`;

  async function run(change: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await change();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const setShown = (show: boolean) =>
    run(async () => {
      await state.mutate((version) => cvApi.setShown(row.id, show, version));
      state.announce(`${row.name} ${show ? "shown on" : "hidden from"} the CV`);
    }, "Couldn't change that.");

  const move = (by: -1 | 1) =>
    run(async () => {
      await state.mutate((version) => cvApi.reorder(row.section, moveId(ids, index, by), version));
      state.announce(`Moved ${row.name} ${by < 0 ? "up" : "down"}`);
      // The row moves in the list, which can take focus with it.
      focusLater(() => (by < 0 ? upRef : downRef).current);
    }, "Couldn't move that.");

  async function remove() {
    const ok = await confirm({
      message: `Delete ${row.name} from the CV?`,
      description: row.orphan
        ? "Its site item is gone, so this only removes what the CV kept for it."
        : "It is only on the CV, so this can't be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    await run(async () => {
      await state.mutate((version) => cvApi.deleteEntry(row.id, version), {
        row: rowRef.current,
      });
      setOpen(false);
      state.announce(`Deleted ${row.name}`);
    }, "Couldn't delete that.");
  }

  const markChecked = () =>
    run(async () => {
      await state.mutate((version) => cvApi.confirmText(row.id, version));
      state.announce(`Marked ${row.name} as checked`);
    }, "Couldn't mark that as checked.");

  const detail = detailOf(row);
  return (
    <li ref={rowRef} id={domId(row.id)} className="cv-row" aria-labelledby={nameId}>
      <div className="cv-row-main">
        <h3 id={nameId} data-row-name tabIndex={-1} className="cv-row-name">
          <button
            ref={openRef}
            type="button"
            className="cv-row-open"
            aria-haspopup="dialog"
            aria-label={`${row.orphan ? "Open" : "Edit"} ${row.name}`}
            onClick={() => setOpen(true)}
          >
            {row.name}
          </button>
        </h3>
        <div className="cv-row-tags">
          {row.orphan ? (
            <Badge tone="warning">Site item deleted</Badge>
          ) : (
            <Badge>{row.record ? "From your site" : "CV only"}</Badge>
          )}
          {row.waiting && <Badge tone="warning">Needs CV text</Badge>}
          {row.entry?.draft && <Badge>Draft</Badge>}
          {aiText && <Badge tone="warning">Written by AI · check it</Badge>}
        </div>
        {detail && <p className="cv-row-detail">{detail}</p>}
        <FormError message={open ? null : error} />
      </div>
      <div className="cv-row-side">
        {!row.orphan && (
          <ShowSwitch
            checked={row.show}
            name={row.name}
            busy={busy}
            onChange={(show) => void setShown(show)}
          />
        )}
        <div className="cv-row-move">
          <Button
            ref={upRef}
            variant="secondary"
            label={`Move ${row.name} up`}
            disabled={busy || index === 0}
            onClick={() => void move(-1)}
          >
            <LuArrowUp aria-hidden="true" />
          </Button>
          <Button
            ref={downRef}
            variant="secondary"
            label={`Move ${row.name} down`}
            disabled={busy || index === ids.length - 1}
            onClick={() => void move(1)}
          >
            <LuArrowDown aria-hidden="true" />
          </Button>
        </div>
      </div>
      <DetailDrawer
        open={open}
        onClose={() => void requestClose()}
        theme={theme}
        size={TEXT_SECTIONS.has(row.section) ? "wide" : "default"}
        title={row.name}
        subtitle={detail || SECTION_LABEL[row.section]}
        footer={
          (deletable || aiText) && (
            <>
              {aiText && (
                <Button
                  variant="secondary"
                  label={`Mark ${row.name} as checked`}
                  disabled={busy}
                  onClick={() => void markChecked()}
                >
                  Mark as checked
                </Button>
              )}
              {deletable && (
                <Button
                  variant="danger"
                  label={`Delete ${row.name}`}
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Delete
                </Button>
              )}
            </>
          )
        }
      >
        <div className="cv-drawer finance-dash">
          <FormError message={error} />
          {row.orphan ? (
            <p className="cw-meta">Its site item was deleted. The CV kept this copy of it.</p>
          ) : (
            row.record && (
              <p className="cw-meta">From your portfolio. Edits here change only the CV.</p>
            )
          )}
          {aiText && <AiTextNote warnings={row.entry?.approved?.warnings ?? []} />}
          <DraftPanel
            row={row}
            state={state}
            onDirty={(d) => {
              dirty.current.draft = d;
            }}
          />
          {!row.orphan && (
            <EntryEditor
              section={row.section}
              row={row}
              state={state}
              onDone={() => void requestClose(true)}
              onDirty={(d) => {
                dirty.current.editor = d;
              }}
            />
          )}
        </div>
      </DetailDrawer>
    </li>
  );
}

function EntrySection({ section, state }: { section: CvSection; state: CvState }) {
  const theme = useContext(FinanceThemeContext);
  const rows = sectionRows(state.data, section);
  const ids = rows.map((r) => r.id);
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const addDirty = useRef(false);
  const focusLater = useFocusAfterRender();
  const confirm = useConfirm();
  const closeAdd = () => {
    addDirty.current = false;
    setAdding(false);
    focusLater(() => addRef.current);
  };
  const requestCloseAdd = async () => {
    if (addDirty.current && !(await confirm(DISCARD))) return;
    closeAdd();
  };
  const label = SECTION_LABEL[section];
  return (
    <Card
      title={label}
      action={
        <Button ref={addRef} label={`Add to ${label}`} onClick={() => setAdding(true)}>
          <LuPlus aria-hidden="true" /> Add
        </Button>
      }
    >
      {section === "projects" && state.data.ai.enabled && (
        <p className="cw-meta tabular-nums">
          AI drafts today: {state.data.ai.used} of {state.data.ai.cap}
        </p>
      )}
      {section === "projects" && <AutoTextButton rows={rows} state={state} />}
      <DetailDrawer
        open={adding}
        onClose={() => void requestCloseAdd()}
        theme={theme}
        size={TEXT_SECTIONS.has(section) ? "wide" : "default"}
        title={`Add to ${label}`}
        subtitle="Only on the CV"
      >
        <div className="cv-drawer finance-dash">
          <EntryEditor
            section={section}
            row={null}
            state={state}
            onDone={closeAdd}
            onDirty={(d) => {
              addDirty.current = d;
            }}
          />
        </div>
      </DetailDrawer>
      {rows.length === 0 ? (
        <p className="cw-meta">Nothing here yet.</p>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ul role="list" data-row-list tabIndex={-1} className="cv-rows" aria-label={label}>
          {rows.map((row, index) => (
            <EntryRow key={row.id} row={row} index={index} ids={ids} state={state} />
          ))}
        </ul>
      )}
    </Card>
  );
}

export const SECTION_TABS = [
  { key: "education", label: "Education" },
  { key: "awards", label: "Awards" },
  { key: "experience", label: "Experience" },
  { key: "projects", label: "Projects" },
  { key: "certifications", label: "Certifications" },
  { key: "coCurricular", label: "Activities" },
  { key: "skills", label: "Skills" },
] as const;
export type SectionTab = (typeof SECTION_TABS)[number]["key"];

/**
 * One section at a time, picked from a row of pills, in CV order. Every
 * section stays mounted, so a form left half-filled is still there.
 */
export function SectionsView({
  state,
  tab,
  onTab,
}: {
  state: CvState;
  tab: SectionTab;
  onTab: (tab: SectionTab) => void;
}) {
  const pane = (key: SectionTab, node: React.ReactNode) => <div hidden={tab !== key}>{node}</div>;
  return (
    <div className="cv-sections">
      <div className="dash-pills fin-views" role="group" aria-label="CV sections">
        {SECTION_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className="dash-pill"
            aria-pressed={tab === t.key}
            onClick={() => onTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {pane("education", <EntrySection section="education" state={state} />)}
      {pane("awards", <ProfileList list="awards" state={state} />)}
      {pane("experience", <EntrySection section="experience" state={state} />)}
      {pane("projects", <EntrySection section="projects" state={state} />)}
      {pane("certifications", <EntrySection section="certifications" state={state} />)}
      {pane("coCurricular", <ProfileList list="coCurricular" state={state} />)}
      {pane("skills", <ProfileList list="skills" state={state} />)}
    </div>
  );
}
