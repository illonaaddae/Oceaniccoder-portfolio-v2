// The owner's living CV. Admin only, like Finance: the sidebar hides it on the
// public read-only dashboard, TabContentExtra never renders it there, and
// /api/cv refuses anyone without the admin session.
import { useEffect, useRef, useState } from "react";
import { Alert, RefreshButton, clockTime } from "../shared/listKit";
import "../Finance/finance.css";
import "./cv.css";
// The Finance building blocks read the dashboard theme from this context.
import { Button, FinanceThemeContext, useFocusAfterRender } from "../Finance/ui";
import { useCv } from "./useCv";
import { SectionsView, type SectionTab } from "./SectionsView";
import { ProfileView } from "./ProfileView";
import { PreviewView } from "./PreviewView";
import { ImportFlow } from "./ImportFlow";
import { BehindBanner, PublishView } from "./PublishView";
import { Checklist, CvNavContext, type OpenView } from "./Checklist";

const VIEWS = [
  { key: "sections", label: "Sections" },
  { key: "profile", label: "Profile" },
  { key: "preview", label: "Preview" },
  { key: "publish", label: "Publish" },
] as const;

type View = (typeof VIEWS)[number]["key"];

export default function CvTab({ theme }: { theme: "light" | "dark" }) {
  const state = useCv();
  const [view, setView] = useState<View>("sections");
  // The import opens on its own while the CV has no name. Another view puts
  // it aside, kept with its preview, until the owner goes back to it; "Fill it
  // in myself" or adding the CV ends it.
  const [importState, setImportState] = useState<"auto" | "aside" | "open" | "done">("auto");
  const unnamed = state.loaded && !state.data.profile?.header.name;
  const importing = importState === "open" || (importState === "auto" && unnamed);
  // Once shown, the import stays until the owner ends it, even if a reload
  // brings a name in from another tab.
  // Only from "auto": on a busy device "Fill it in myself" can be clicked
  // before this runs, and that "done" must not be turned back into "open".
  useEffect(() => {
    if (importState === "auto" && unnamed) setImportState((now) => (now === "auto" ? "open" : now));
  }, [importState, unnamed]);
  const importStateNow = useRef(importState);
  importStateNow.current = importState;
  const importKept = importing || importState === "aside";
  // A read CV waiting for "Add to my CV": nothing of it is on the CV yet.
  const [importPending, setImportPending] = useState(false);
  const views = useRef<HTMLDivElement>(null);
  const focusLater = useFocusAfterRender();
  const show = (next: View, focus?: () => HTMLElement | null) => {
    setView(next);
    // The open view's first heading, so a screen reader hears where it is.
    focusLater(() => {
      if (focus) return focus();
      // Sections hides the tabs not open, and a hidden heading can't take focus.
      const heading = [
        ...(views.current?.querySelectorAll<HTMLElement>(
          `[data-view="${next}"] h2, [data-view="${next}"] h3`,
        ) ?? []),
      ].find((h) => !h.parentElement?.closest(`[data-view="${next}"] [hidden]`));
      if (heading && !heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      return heading ?? views.current;
    });
  };
  const [sectionTab, setSectionTab] = useState<SectionTab>("education");
  const open: OpenView = (next, focus, section) => {
    if (section) setSectionTab(section);
    if (importing) setImportState("aside");
    show(next, focus);
  };

  const backToImport = (focusSelector: string) => {
    setImportState("open");
    focusLater(() => document.querySelector<HTMLElement>(focusSelector));
  };

  async function refresh() {
    if (await state.reload()) state.announce(`Updated ${clockTime(new Date())}`);
  }

  return (
    <FinanceThemeContext.Provider value={theme}>
      <CvNavContext.Provider value={open}>
        <div className="cw lp fin finance-dash cv-dash">
          <header className="cw-head">
            <div className="cw-head-text">
              <h1>CV</h1>
              {state.updatedAt && (
                <p className="cw-meta lp-updated">
                  {state.stale
                    ? `Couldn't refresh. Last updated ${clockTime(state.updatedAt)}`
                    : `Updated ${clockTime(state.updatedAt)}`}
                </p>
              )}
            </div>
            <div className="cw-head-actions">
              <RefreshButton loading={state.loading} onRefresh={() => void refresh()} />
            </div>
          </header>
          <div className="dash-pills fin-views" role="group" aria-label="CV views">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                className="dash-pill"
                aria-pressed={!importing && view === v.key}
                onClick={() => {
                  if (importing) setImportState("aside");
                  setView(v.key);
                }}
              >
                {v.label}
              </button>
            ))}
          </div>
          <p role="status" className="sr-only">
            <span key={state.announcement.n}>{state.announcement.text}</span>
          </p>
          {state.error && <Alert onDismiss={state.clearError}>{state.error}</Alert>}
          {!state.loaded ? (
            <p className="cw-meta" role="status">
              {state.loading ? "Loading your CV…" : "Couldn't load your CV. Try Refresh."}
            </p>
          ) : (
            // Focus lands here when a change takes away the last row of a list.
            // Every view stays mounted and only the open one shows, so a form
            // left half-filled is still there when its view opens again.
            <div data-cv-view tabIndex={-1} className="fin-view cv-view" ref={views}>
              {importState === "aside" &&
                (importPending ? (
                  <div className="cv-banner">
                    <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                      Your CV import isn&apos;t added yet. Your header, awards, skills and the items
                      it found go on your CV only once you add them.
                    </p>
                    <Button
                      variant="primary"
                      onClick={() => backToImport("[data-cv-import] h2[tabindex]")}
                    >
                      Review and add
                    </Button>
                  </div>
                ) : (
                  <div className="mb-4">
                    <Button onClick={() => backToImport("[data-cv-import] h2[tabindex]")}>
                      Back to the CV import
                    </Button>
                  </div>
                ))}
              <BehindBanner state={state} />
              {!importing && (
                <Checklist
                  state={state}
                  open={open}
                  // While a read CV waits, the banner's Review and add is the way back.
                  onImport={
                    importPending
                      ? undefined
                      : () => {
                          setImportState("open");
                          focusLater(() =>
                            document.querySelector<HTMLElement>(
                              "[data-cv-import] input[type=file]",
                            ),
                          );
                        }
                  }
                />
              )}
              {importKept && (
                <div data-cv-import hidden={!importing}>
                  <ImportFlow
                    state={state}
                    onPending={setImportPending}
                    onDone={() => {
                      // An add that lands while the owner is in another view
                      // leaves her there.
                      const aside = importStateNow.current === "aside";
                      setImportState("done");
                      if (!aside) show("sections");
                    }}
                  />
                </div>
              )}
              <div data-view="sections" hidden={importing || view !== "sections"}>
                <SectionsView state={state} tab={sectionTab} onTab={setSectionTab} />
              </div>
              <div data-view="profile" hidden={importing || view !== "profile"}>
                <ProfileView state={state} />
              </div>
              <div data-view="preview" hidden={importing || view !== "preview"}>
                <PreviewView state={state} />
              </div>
              <div data-view="publish" hidden={importing || view !== "publish"}>
                <PublishView state={state} />
              </div>
            </div>
          )}
        </div>
      </CvNavContext.Provider>
    </FinanceThemeContext.Provider>
  );
}
