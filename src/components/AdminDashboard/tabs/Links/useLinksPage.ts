import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_LINKS_PAGE, type LinksPage } from "@/redesign/links/model";
import { getAdminLinksPage, saveLinksPage } from "@/services/api/linksPage";
import { useDash } from "../../shell/DashContext";

export const CONFLICT = "This changed meanwhile. Reload and try again.";
/** A first save refused because a page was saved elsewhere, which the tab then loads. */
export const CREATED_ELSEWHERE = "Your links page was saved elsewhere. It's loaded now.";

const isConflict = (err: unknown) => (err as { status?: number })?.status === 409;

/** What the error toast says for a refused save: the server's reason, or the conflict. */
function saveError(err: unknown): string {
  if (isConflict(err)) return CONFLICT;
  const why = err instanceof Error && err.message ? err.message : "try again";
  return `Couldn't save the links page: ${why}`;
}

/**
 * The Links tab's copy of the page: read once (hidden entries included),
 * edited in memory, saved whole by `save`, the one way it reaches the site.
 * `update` takes a function that returns a new page (see pageEdits.ts);
 * nothing here changes a page in place. Each save sends the version last read
 * or saved, so a change made elsewhere meanwhile is refused, not overwritten.
 */
export function useLinksPage() {
  const { toast } = useDash();
  const [page, setPage] = useState<LinksPage | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [rowId, setRowId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Read by save() between renders: the latest page, row and version, and whether one is running.
  const pageRef = useRef(page);
  pageRef.current = page;
  const rowRef = useRef<{ rowId: string | null; etag: string | null }>({
    rowId: null,
    etag: null,
  });
  const busy = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const read = await getAdminLinksPage();
      rowRef.current = { rowId: read.rowId, etag: read.etag };
      setRowId(read.rowId);
      setPage(read.page);
      setSavedJson(JSON.stringify(read.page));
    } catch (err) {
      setPage(null);
      setError(err instanceof Error && err.message ? err.message : "Couldn't load the links page.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = page !== null && JSON.stringify(page) !== savedJson;

  // Leaving the site with unsaved changes asks first (as the quote editor does).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: Event) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = useCallback((fn: (p: LinksPage) => LinksPage) => {
    setPage((p) => (p ? fn(p) : p));
  }, []);

  const persist = useCallback(
    async (next: LinksPage, done: string): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setSaving(true);
      const creating = rowRef.current.rowId === null;
      try {
        const saved = await saveLinksPage(rowRef.current.rowId, next, rowRef.current.etag);
        rowRef.current = saved;
        setRowId(saved.rowId);
        setSavedJson(JSON.stringify(next));
        toast.success(done);
        return true;
      } catch (err) {
        // A page was saved from elsewhere since this tab read "no page": show that one.
        if (creating && isConflict(err)) {
          toast.error(CREATED_ELSEWHERE);
          busy.current = false;
          await load();
          return false;
        }
        toast.error(saveError(err));
        // Otherwise the page keeps every unsaved change, so a retry sends them again.
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [toast, load],
  );

  /** Saves the page as it is now. */
  const save = useCallback(async (): Promise<boolean> => {
    const current = pageRef.current;
    if (!current || busy.current) return false;
    return persist(current, "Links page saved.");
  }, [persist]);

  /** Saves a copy of the starting content as her page. Only while there is no row. */
  const useStarting = useCallback(async (): Promise<boolean> => {
    if (busy.current || rowRef.current.rowId !== null) return false;
    const next = window.structuredClone(DEFAULT_LINKS_PAGE);
    setPage(next);
    return persist(next, "Starting links saved.");
  }, [persist]);

  return {
    page,
    rowId,
    dirty,
    saving,
    loading,
    error,
    update,
    save,
    useStarting,
    reload: load,
  };
}

export type LinksPageState = ReturnType<typeof useLinksPage>;
