// The CV tab's steps, in the order the owner takes them: header, CV text for
// projects, preview, publish. Each step opens the view where it is done.
import type React from "react";
import { createContext, useContext, useId } from "react";
import { FinanceThemeContext, focusRing, muted, strong } from "../Finance/ui";
import { Badge } from "./fields";
import { sectionRows } from "./cvItems";
import type { CvState } from "./useCv";
import type { SectionTab } from "./SectionsView";

export type CvView = "sections" | "profile" | "preview" | "publish";

/** Opens a CV view; `section` picks the Sections tab to show. */
export type OpenView = (
  view: CvView,
  focus?: () => HTMLElement | null,
  section?: SectionTab,
) => void;

export const CvNavContext = createContext<OpenView>(() => {});
export const useOpenView = () => useContext(CvNavContext);

function Step({
  n,
  label,
  status,
  onOpen,
  extra,
}: {
  n: number;
  label: string;
  status?: string;
  onOpen?: () => void;
  /** Another way to do the step, after the label. */
  extra?: React.ReactNode;
}) {
  const theme = useContext(FinanceThemeContext);
  return (
    <li className="flex min-h-11 items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums"
        style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
      >
        {n}
      </span>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={`min-h-11 rounded text-left text-sm font-semibold underline underline-offset-4 ${focusRing(theme)}`}
          style={strong}
        >
          {label}
        </button>
      ) : (
        <span className="text-sm font-semibold" style={strong}>
          {label}
        </span>
      )}
      {status && <span className="sr-only">: </span>}
      {status && <Badge tone={status === "Done" ? "neutral" : "warning"}>{status}</Badge>}
      {extra}
    </li>
  );
}

export function Checklist({
  state,
  open,
  onImport,
}: {
  state: CvState;
  open: OpenView;
  /** Opens the CV import: offered always, so an updated PDF can be imported again. */
  onImport?: () => void;
}) {
  const id = useId();
  const theme = useContext(FinanceThemeContext);
  const named = Boolean(state.data.profile?.header.name);
  const waiting = sectionRows(state.data, "projects").filter((r) => r.waiting);
  return (
    <section aria-labelledby={id} className="glass-card mb-6 rounded-xl p-4 sm:p-5">
      <h2 id={id} className="mb-2 text-sm font-semibold uppercase tracking-wide" style={muted}>
        Your CV, step by step
      </h2>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ol role="list" aria-labelledby={id} className="grid gap-1 sm:grid-cols-2">
        <Step
          n={1}
          label="Your header"
          status={named ? "Done" : "To do"}
          extra={
            onImport && (
              <>
                {!named && (
                  <span className="text-sm" style={muted}>
                    or
                  </span>
                )}
                <button
                  type="button"
                  onClick={onImport}
                  className={`min-h-11 rounded text-left text-sm font-semibold underline underline-offset-4 ${focusRing(theme)}`}
                  style={strong}
                >
                  {named ? "Import my CV again" : "Import my CV"}
                </button>
              </>
            )
          }
          onOpen={() =>
            open("profile", () =>
              document.querySelector<HTMLElement>('[data-view="profile"] [name="name"]'),
            )
          }
        />
        {waiting.length > 0 ? (
          <Step
            n={2}
            label={`Projects need CV text (${waiting.length} left)`}
            onOpen={() =>
              open(
                "sections",
                () => document.getElementById(`cv-row-${waiting[0].id}-name`),
                "projects",
              )
            }
          />
        ) : (
          <Step n={2} label="Projects have CV text" status="Done" />
        )}
        <Step n={3} label="Preview" onOpen={() => open("preview")} />
        <Step
          n={4}
          label="Publish"
          status={state.data.publish ? "Done" : undefined}
          onOpen={() => open("publish")}
        />
      </ol>
    </section>
  );
}
