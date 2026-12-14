import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  LuChevronRight,
  LuFileCheck,
  LuFileX,
  LuFiles,
  LuHardDrive,
  LuSparkles,
  LuTriangleAlert,
} from "react-icons/lu";
import { Pagination } from "@/components/common/Pagination";
import { deleteImage, listMediaFiles } from "@/services/api/storage";
import { setPlatformLogoUrl } from "@/services/api/settings";
import { applyPlatformLogoOverrides } from "@/utils/platformLogos";
import { useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { Alert, Kpi, KpiRow, RefreshButton, clockTime } from "./shared/listKit";
import {
  collectAllUrls,
  formatBytes,
  markFiles,
  platformsWith,
  type PlatformEntry,
  type StorageFile,
} from "./Storage/storageScan";
import { deleteEach } from "./Storage/cleanUp";
import { FileDrawer, FileImage, LOGO_SOURCE, LogoDrawer, LogoTile } from "./Storage/StorageDrawers";
import "./Storage/storage.css";

const PAGE_SIZE = 10;

type View = "orphans" | "inUse" | "logos";

interface StorageCleanupTabProps {
  theme: "light" | "dark";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const StorageCleanupTab: React.FC<StorageCleanupTabProps> = ({ theme }) => {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  // The bulk clean-up's progress, while it runs.
  const [cleaning, setCleaning] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collectionErrors, setCollectionErrors] = useState<string[]>([]);
  // True only while `files` comes from a scan whose reads all returned.
  const [scanFinished, setScanFinished] = useState(false);
  const [scannedAt, setScannedAt] = useState<Date | null>(null);
  // Announced once when a full scan ends. Fixed at that moment, so a delete
  // afterwards doesn't change it and get announced as a new result.
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  // Replacing a logo starts a scan while another may still run. Only the
  // latest may commit, or an older one could list the new logo as an orphan.
  const latestScan = useRef(0);
  const [platforms, setPlatforms] = useState<PlatformEntry[]>(() => platformsWith({}));
  const [logoOpen, setLogoOpen] = useState<string | null>(null);
  const [savingLogo, setSavingLogo] = useState<string | null>(null);
  const [view, setView] = useState<View>("orphans");
  const [orphanPage, setOrphanPage] = useState(0);
  const [inUsePage, setInUsePage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  // A collection that couldn't be read may still use any file listed as an
  // orphan, so nothing can be deleted until a scan reads them all.
  const deleteBlocked = !scanFinished || collectionErrors.length > 0;
  // Read after the confirm closes: a scan may have started while it was open.
  const blockedRef = useRef(deleteBlocked);
  blockedRef.current = deleteBlocked;

  // Files, errors and the delete gate change together, and only once every
  // read has returned. A failed scan leaves no files listed, so a list from
  // an earlier scan can never sit next to a clean error state.
  const loadFiles = useCallback(async () => {
    const scanId = ++latestScan.current;
    setLoading(true);
    setError(null);
    setScanFinished(false);
    setScanSummary(null);
    try {
      const [mediaFiles, scan] = await Promise.all([listMediaFiles(), collectAllUrls()]);
      if (scanId !== latestScan.current) return;
      const mapped = markFiles(mediaFiles, scan.refs);
      setFiles(mapped);
      setCollectionErrors(scan.errors);
      // On a failed read, keep showing the logos already on screen.
      if (scan.overrides) setPlatforms(platformsWith(scan.overrides));
      setScanFinished(true);
      setScannedAt(new Date());
      // The warning alert only speaks when it first appears, so a repeat
      // partial scan is announced here too.
      const unread = scan.errors.length;
      const orphanCount = mapped.filter((f) => f.isOrphan).length;
      setScanSummary(
        unread > 0
          ? `Scan finished. ${plural(unread, "collection", "collections")} could not be read.`
          : `Scan finished: ${orphanCount} orphaned ${orphanCount === 1 ? "file" : "files"}`,
      );
      setOrphanPage(0);
      setInUsePage(0);
    } catch (err) {
      if (scanId !== latestScan.current) return;
      setFiles([]);
      setCollectionErrors([]);
      setOpenId(null);
      setError(err instanceof Error ? err.message : "Failed to load storage files");
    } finally {
      if (scanId === latestScan.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleDelete = async (file: StorageFile) => {
    if (deleteBlocked || deleting || cleaning) return;
    const ok = await confirm({
      message: `Delete ${file.name}?`,
      description: "The file and its resized copies are removed from storage.",
      confirmLabel: "Delete file",
    });
    if (!ok || blockedRef.current) return;
    setDeleting(file.$id);
    try {
      await deleteImage(file.$id);
      setFiles((prev) => prev.filter((f) => f.$id !== file.$id));
      setOpenId(null);
      toast.success(`Deleted ${file.name}.`);
    } catch (err) {
      toast.error(
        `Couldn't delete ${file.name}. ${err instanceof Error ? err.message : "Try again."}`,
      );
    } finally {
      setDeleting(null);
    }
  };

  /**
   * Deletes every unused file older than a day, after one confirm. The scan
   * runs again first and only files still unused are deleted, in case a row
   * started using one while the list was on screen.
   */
  const handleCleanUp = async () => {
    if (deleteBlocked || deleting || cleaning || cleanable.length === 0) return;
    const chosen = cleanable;
    const n = chosen.length;
    const size = formatBytes(chosen.reduce((s, f) => s + f.sizeOriginal, 0));
    const kept = orphans.length - n;
    const ok = await confirm({
      message: `Delete ${plural(n, "unused file", "unused files")}?`,
      description:
        `This frees ${size}. Nothing on the site or in the dashboard links to ${n === 1 ? "it" : "them"}, ` +
        `and each file goes with its resized copies.` +
        (kept > 0
          ? ` ${plural(kept, "newer file", "newer files")}, uploaded in the last day or at an unknown time, ${kept === 1 ? "stays" : "stay"}.`
          : ""),
      confirmLabel: `Delete ${plural(n, "file", "files")}`,
    });
    if (!ok || blockedRef.current) return;
    setCleaning({ done: 0, total: n });
    try {
      const [mediaFiles, scan] = await Promise.all([listMediaFiles(), collectAllUrls()]);
      if (scan.errors.length > 0) {
        toast.error("Some collections couldn't be read, so nothing was deleted. Try again.");
        return;
      }
      const stillUnused = new Set(
        markFiles(mediaFiles, scan.refs)
          .filter((f) => f.isOrphan && !f.isRecent)
          .map((f) => f.$id),
      );
      const targets = chosen.filter((f) => stillUnused.has(f.$id));
      setCleaning({ done: 0, total: targets.length });
      const { deleted, failed } = await deleteEach(
        targets.map((f) => f.$id),
        deleteImage,
        (done) => setCleaning({ done, total: targets.length }),
      );
      const gone = new Set(deleted);
      const freed = formatBytes(
        targets.filter((f) => gone.has(f.$id)).reduce((s, f) => s + f.sizeOriginal, 0),
      );
      if (failed.length > 0) {
        toast.error(
          `Deleted ${plural(deleted.length, "file", "files")}. ` +
            `${plural(failed.length, "file", "files")} couldn't be deleted. Try again.`,
        );
      } else if (deleted.length > 0) {
        toast.success(`Freed ${freed}: ${plural(deleted.length, "file", "files")} deleted.`);
      } else {
        toast.success("Nothing to delete: those files are in use now.");
      }
    } catch (err) {
      toast.error(`Couldn't clean up. ${err instanceof Error ? err.message : "Try again."}`);
    } finally {
      setCleaning(null);
      await loadFiles();
    }
  };

  const handleReplaceLogo = async (platformName: string, newFileUrl: string) => {
    setSavingLogo(platformName);
    try {
      await setPlatformLogoUrl(platformName, newFileUrl);
      applyPlatformLogoOverrides({ [platformName]: newFileUrl });
      setPlatforms((prev) =>
        prev.map((p) =>
          p.name === platformName ? { ...p, currentUrl: newFileUrl, source: "custom" } : p,
        ),
      );
      setLogoOpen(null);
      toast.success(`${platformName} logo updated.`);
      await loadFiles();
    } catch (err) {
      toast.error(
        `Couldn't save the ${platformName} logo. ${err instanceof Error ? err.message : "Try again."}`,
      );
    } finally {
      setSavingLogo(null);
    }
  };

  // Single-pass partition.
  const { orphans, inUse } = files.reduce<{ orphans: StorageFile[]; inUse: StorageFile[] }>(
    (acc, f) => {
      (f.isOrphan ? acc.orphans : acc.inUse).push(f);
      return acc;
    },
    { orphans: [], inUse: [] },
  );
  const orphanSize = orphans.reduce((s, f) => s + f.sizeOriginal, 0);
  // What a bulk clean-up deletes: unused files older than a day.
  const cleanable = orphans.filter((f) => !f.isRecent);
  const counted = scanFinished && !loading;

  const listed = view === "orphans" ? orphans : inUse;
  const page = view === "orphans" ? orphanPage : inUsePage;
  const setPage = view === "orphans" ? setOrphanPage : setInUsePage;
  const pageItems = listed.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const openFile = files.find((f) => f.$id === openId) ?? null;
  const openLogo = platforms.find((p) => p.name === logoOpen) ?? null;

  const views: { key: View; label: string; n: number | null }[] = [
    { key: "orphans", label: "Orphaned", n: counted ? orphans.length : null },
    { key: "inUse", label: "In use", n: counted ? inUse.length : null },
    { key: "logos", label: "Logos", n: platforms.length },
  ];

  const fileRow = (f: StorageFile) => (
    <li key={f.$id}>
      <button
        type="button"
        className="cw-row lp-row sto-row"
        aria-haspopup="dialog"
        onClick={() => setOpenId(f.$id)}
      >
        <span className="cw-who">
          <FileImage file={f} width={480} className="sto-thumb" />
          <span className="cw-who-text">
            <span className="cw-name">{f.name}</span>
            <span className="cw-meta">
              <span className="sr-only">, </span>
              {f.isOrphan ? f.mimeType : `Used in ${f.usedIn.join(", ")}`}
            </span>
          </span>
        </span>
        <span className="cw-cell cw-date">
          <span className="sr-only">, </span>
          {formatBytes(f.sizeOriginal)}
        </span>
        <span className="cw-status" data-tone={f.isOrphan ? "warn" : "ok"}>
          <span className="sr-only">, </span>
          {f.isOrphan ? "Orphaned" : "In use"}
        </span>
        <LuChevronRight className="cw-go" aria-hidden="true" />
      </button>
    </li>
  );

  const fileList = () => {
    if (loading) {
      return (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      );
    }
    if (!scanFinished || listed.length === 0) {
      return (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            {view === "orphans" ? <LuFileX /> : <LuFileCheck />}
          </span>
          <p className="cw-empty-title">
            {!scanFinished
              ? "The scan did not finish. Refresh to try again."
              : view === "orphans"
                ? "No orphaned files"
                : "No files in use"}
          </p>
        </div>
      );
    }
    const name = view === "orphans" ? "Orphaned files" : "Files in use";
    return (
      <>
        <div className="cw-list">
          <div className="cw-cols lp-cols sto-cols" aria-hidden="true">
            <span className="lp-col">File</span>
            <span className="lp-col">Size</span>
            <span className="lp-col">Status</span>
          </div>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
          <ul role="list" aria-label={name}>
            {pageItems.map(fileRow)}
          </ul>
        </div>
        <Pagination
          page={page + 1}
          totalItems={listed.length}
          pageSize={PAGE_SIZE}
          onPageChange={(p) => setPage(p - 1)}
          theme={theme}
          label={`${name} pages`}
        />
      </>
    );
  };

  const logoList = () => (
    <div className="cw-list">
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
      <ul role="list" aria-label="Platform logos">
        {platforms.map((p) => (
          <li key={p.name}>
            <div className="cw-row lp-row sto-logo-row">
              <span className="cw-who">
                <LogoTile platform={p} />
                <span className="cw-who-text">
                  <span className="cw-name">{p.name}</span>
                  <span className="cw-meta">
                    <span className="sr-only">, </span>
                    {LOGO_SOURCE[p.source]}
                  </span>
                </span>
              </span>
              <button
                type="button"
                className="rd-btn rd-btn-secondary cw-btn"
                aria-haspopup="dialog"
                aria-label={`${p.currentUrl ? "Replace" : "Upload"} the ${p.name} logo`}
                onClick={() => setLogoOpen(p.name)}
              >
                {p.currentUrl ? "Replace" : "Upload"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="cw lp sto">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Storage</h1>
          <p className="cw-meta lp-updated">
            {loading
              ? "Scanning storage…"
              : !scanFinished || !scannedAt
                ? "No scan results."
                : `Updated ${clockTime(scannedAt)}`}
          </p>
        </div>
        <div className="cw-head-actions">
          {counted && (cleanable.length > 0 || cleaning) && (
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-haspopup="dialog"
              aria-disabled={deleteBlocked || !!cleaning || !!deleting || undefined}
              onClick={() => void handleCleanUp()}
            >
              <LuSparkles aria-hidden="true" />
              {cleaning
                ? `Deleting ${cleaning.done} of ${cleaning.total}…`
                : `Clean up ${plural(cleanable.length, "file", "files")}`}
            </button>
          )}
          <RefreshButton loading={loading} onRefresh={() => void loadFiles()} />
        </div>
      </header>

      {/* Always mounted, so screen readers announce its text when it changes. */}
      <p className="sr-only" role="status">
        {cleaning ? "Cleaning up…" : loading ? "Scanning…" : scanSummary}
      </p>

      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}
      {collectionErrors.length > 0 && (
        <div className="lp-banner" role="alert">
          <LuTriangleAlert aria-hidden="true" />
          <div className="sto-errors">
            <p>
              Some collections could not be scanned, so files listed as orphans may still be in use.
              Deleting is turned off until a scan reads every collection. Refresh to try again.
            </p>
            <ul>
              {collectionErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {(loading || scanFinished) && (
        <KpiRow loading={loading}>
          <Kpi icon={LuFiles} label="Files">
            {files.length}
          </Kpi>
          <Kpi icon={LuFileX} label="Orphaned" tone={orphans.length ? "warn" : undefined}>
            {orphans.length}
          </Kpi>
          <Kpi icon={LuHardDrive} label="Can free">
            {formatBytes(orphanSize)}
          </Kpi>
          <Kpi icon={LuFileCheck} label="In use">
            {inUse.length}
          </Kpi>
        </KpiRow>
      )}

      <div className="dash-pills" role="group" aria-label="Storage views">
        {views.map((v) => (
          <button
            key={v.key}
            type="button"
            className="dash-pill"
            aria-pressed={view === v.key}
            onClick={() => setView(v.key)}
          >
            {v.label}
            {v.n !== null && (
              <span className="dash-pill-n">
                <span className="sr-only">, </span>
                {v.n}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "logos" ? logoList() : fileList()}

      <FileDrawer
        file={openFile}
        theme={theme}
        deleting={!!openFile && deleting === openFile.$id}
        deleteBlocked={deleteBlocked || !!cleaning}
        onClose={() => setOpenId(null)}
        onDelete={(f) => void handleDelete(f)}
      />
      <LogoDrawer
        platform={openLogo}
        theme={theme}
        saving={!!openLogo && savingLogo === openLogo.name}
        onClose={() => setLogoOpen(null)}
        onSave={(name, url) => void handleReplaceLogo(name, url)}
      />
    </div>
  );
};

export default StorageCleanupTab;
