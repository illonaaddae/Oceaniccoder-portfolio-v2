import { useEffect, useId, useState } from "react";
import {
  LuCalendar,
  LuDatabase,
  LuFileType,
  LuImage,
  LuLoader,
  LuRuler,
  LuSave,
  LuTrash2,
} from "react-icons/lu";
import { getOptimizedImageUrl } from "@/utils/imageOptimizer";
import { ImageUpload } from "@/components/AdminDashboard/ImageUpload";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { Facts, dateTime, type Fact } from "../shared/listKit";
import { formatBytes, type PlatformEntry, type StorageFile } from "./storageScan";

export const BLOCKED_REASON = "Deleting is off because some collections could not be scanned.";

/**
 * A file's picture: its resized copy, then the original if that copy is
 * missing, then an icon. Decorative where the file is named beside it.
 */
export function FileImage({
  file,
  width,
  className,
  alt = "",
}: {
  file: StorageFile;
  width: number;
  className: string;
  alt?: string;
}) {
  const sized = getOptimizedImageUrl(file.url, width);
  const [src, setSrc] = useState<string | null>(sized);
  useEffect(() => setSrc(sized), [sized]);
  if (!file.mimeType.startsWith("image/") || !src) {
    return (
      <span className={`${className} sto-noimg`} aria-hidden={alt ? undefined : "true"}>
        <LuImage aria-hidden="true" />
        {alt && <span className="sr-only">{alt}: no preview</span>}
      </span>
    );
  }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- load fallback, not a user interaction
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => setSrc(src !== file.url ? file.url : null)}
    />
  );
}

/** One file: a larger preview, its facts, and Delete when nothing uses it. */
export function FileDrawer({
  file,
  theme,
  deleting,
  deleteBlocked,
  onClose,
  onDelete,
}: {
  file: StorageFile | null;
  theme: "light" | "dark";
  deleting: boolean;
  deleteBlocked: boolean;
  onClose: () => void;
  onDelete: (f: StorageFile) => void;
}) {
  const reasonId = useId();
  const off = deleting || deleteBlocked;
  const facts: Fact[] = file
    ? [
        { icon: LuRuler, label: "Size", value: formatBytes(file.sizeOriginal) },
        { icon: LuFileType, label: "Type", value: file.mimeType },
        {
          icon: LuCalendar,
          label: "Uploaded",
          value: dateTime(file.$createdAt) || "Unknown",
        },
        {
          icon: LuDatabase,
          label: "Used in",
          value: file.isOrphan ? "Nothing" : file.usedIn.join(", "),
        },
      ]
    : [];

  return (
    <DetailDrawer
      open={!!file}
      onClose={onClose}
      theme={theme}
      title={file?.name}
      subtitle={
        file && (
          <span className="cw-status" data-tone={file.isOrphan ? "warn" : "ok"}>
            {file.isOrphan ? "Orphaned" : "In use"}
          </span>
        )
      }
      footer={
        file?.isOrphan && (
          <button
            type="button"
            className="cw-delete lp-end"
            aria-disabled={off || undefined}
            aria-describedby={deleteBlocked ? reasonId : undefined}
            onClick={() => {
              if (!off) onDelete(file);
            }}
          >
            {deleting ? (
              <LuLoader aria-hidden="true" className="lp-spin" />
            ) : (
              <LuTrash2 aria-hidden="true" />
            )}
            {deleting ? "Deleting…" : "Delete file"}
          </button>
        )
      }
    >
      {file && (
        <div className="sto-drawer">
          <div className="sto-preview">
            <FileImage
              file={file}
              width={960}
              className="sto-preview-img"
              alt={`Preview of ${file.name}`}
            />
          </div>
          {file.isOrphan && deleteBlocked && (
            <p id={reasonId} className="lp-note">
              {BLOCKED_REASON}
            </p>
          )}
          <Facts label="File details" facts={facts} />
        </div>
      )}
    </DetailDrawer>
  );
}

/** A platform's logo on a light tile (logos are drawn for light paper). */
export function LogoTile({ platform, large }: { platform: PlatformEntry; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [platform.currentUrl]);
  const url = platform.currentUrl;
  return (
    <span className="sto-logo" data-large={large || undefined} aria-hidden="true">
      {url && !failed ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- load fallback, not a user interaction
        <img src={url} alt="" onError={() => setFailed(true)} />
      ) : (
        <LuImage />
      )}
    </span>
  );
}

export const LOGO_SOURCE: Record<PlatformEntry["source"], string> = {
  custom: "Custom logo",
  bundled: "Bundled logo",
  cdn: "No local file: using CDN",
};

/**
 * Replace a platform's logo: upload or paste a link, then save. The upload
 * only fills the field; nothing is saved until Save, so a link being typed
 * isn't saved a letter at a time.
 */
export function LogoDrawer({
  platform,
  theme,
  saving,
  onClose,
  onSave,
}: {
  platform: PlatformEntry | null;
  theme: "light" | "dark";
  saving: boolean;
  onClose: () => void;
  onSave: (name: string, url: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const name = platform?.name;
  const current = platform?.currentUrl ?? "";
  useEffect(() => setDraft(current), [name, current]);
  const url = draft.trim();
  const canSave = !!url && url !== current && !saving;

  return (
    <DetailDrawer
      open={!!platform}
      onClose={onClose}
      theme={theme}
      lead={platform && <LogoTile platform={platform} large />}
      title={platform && `${platform.name} logo`}
      subtitle={platform && LOGO_SOURCE[platform.source]}
      footer={
        platform && (
          <>
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-disabled={!canSave || undefined}
              onClick={() => {
                if (canSave) onSave(platform.name, url);
              }}
            >
              {saving ? (
                <LuLoader aria-hidden="true" className="lp-spin" />
              ) : (
                <LuSave aria-hidden="true" />
              )}
              {saving ? "Saving…" : "Save logo"}
            </button>
            <button type="button" className="rd-btn rd-btn-secondary cw-btn" onClick={onClose}>
              Cancel
            </button>
          </>
        )
      }
    >
      {platform && (
        <div className="sto-drawer sto-logo-form">
          <ImageUpload
            value={draft}
            onChange={setDraft}
            label="Logo"
            theme={theme}
            maxSizeMB={2}
            accept="image/*"
          />
        </div>
      )}
    </DetailDrawer>
  );
}
