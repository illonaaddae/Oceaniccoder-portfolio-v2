import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_LINKS_PAGE, type LinksPage } from "@/redesign/links/model";
import { getAdminLinksPage, saveLinksPage } from "@/services/api/linksPage";
import { useDash } from "../../shell/DashContext";

export const CONFLICT = "This changed meanwhile. Reload and try again.";

/** What the error toast says for a refused save: the server's reason, or the conflict. */
function saveError(err: unknown): string {
  if ((err as { status?: number })?.status === 409) return CONFLICT;
  const why = err instanceof Error && err.message ? err.message : "try again";
  return `Couldn't save the links page: ${why}`;
}

/**
 * The Links tab's copy of the page: read once (hidden entries included),
 * edited in memory, saved whole. `update` takes a function that returns a new
 * page (see pageEdits.ts); nothing here changes a page in place.
 */
export function useLinksPage() {
  const { toast } = useDash();
  const [page, setPage] = useState<LinksPage | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [rowId, setRowId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Read by save() between renders: the latest page and row, and whether one is running.
  const pageRef = useRef(page);
  pageRef.current = page;
  const rowRef = useRef(rowId);
  rowRef.current = rowId;
  const busy = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const read = await getAdminLinksPage();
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
      try {
        const id = await saveLinksPage(rowRef.current, next);
        setRowId(id);
        setSavedJson(JSON.stringify(next));
        toast.success(done);
        return true;
      } catch (err) {
        // The page keeps every unsaved change, so a retry sends them again.
        toast.error(saveError(err));
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [toast],
  );

  /** Saves the page, after applying `fn` to it when given (a drawer's change). */
  const save = useCallback(
    async (fn?: (p: LinksPage) => LinksPage): Promise<boolean> => {
      const current = pageRef.current;
      if (!current || busy.current) return false;
      const next = fn ? fn(current) : current;
      if (next !== current) setPage(next);
      return persist(next, "Links page saved.");
    },
    [persist],
  );

  /** Saves a copy of the starting content as her page (no row yet). */
  const useStarting = useCallback(async (): Promise<boolean> => {
    if (busy.current) return false;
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
