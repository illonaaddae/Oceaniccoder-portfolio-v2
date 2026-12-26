import { useEffect, useId, useRef, useState } from "react";
import { LuLink, LuSave } from "react-icons/lu";
import {
  isAllowedLink,
  isHttpsUrl,
  newId,
  type LinkIcon,
  type LinkItem,
} from "@/redesign/links/model";
import { LinkGlyph } from "@/redesign/links/linkIcons";
import { CustomSelect } from "@/components/ui/CustomSelect";
import ImageUpload from "../../ImageUpload";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { Counter, Switch } from "./controls";
import { LIMITS, iconForUrl } from "./pageEdits";

export const LINK_RULE = "Use a link that starts with https://, mailto: or /";
const PICTURE_RULE = "Use a picture link that starts with https://";

const ICONS: { value: LinkIcon; label: string }[] = [
  { value: "instagram", label: "Instagram" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "youtube", label: "YouTube" },
  { value: "tiktok", label: "TikTok" },
  { value: "github", label: "GitHub" },
  { value: "x", label: "X" },
  { value: "spotify", label: "Spotify" },
  { value: "applemusic", label: "Apple Music" },
  { value: "mail", label: "Email" },
  { value: "user", label: "Person" },
  { value: "pen", label: "Pen" },
  { value: "quote", label: "Quote" },
  { value: "globe", label: "Globe" },
  { value: "link", label: "Link" },
  { value: "tool", label: "Tool" },
];
const ICON_OPTIONS = ICONS.map((o) => ({ ...o, icon: <LinkGlyph name={o.value} /> }));

const SIZES: { value: LinkItem["size"]; label: string }[] = [
  { value: "full", label: "Full" },
  { value: "half", label: "Half" },
];

interface Props {
  open: boolean;
  /** The item to edit; null adds a new one. */
  item: LinkItem | null;
  theme: "light" | "dark";
  /** Ids already on the page, so a new item gets one of its own. */
  takenIds: Set<string>;
  /** Puts the item on the page and saves it; resolves false when the save failed. */
  onSave: (item: LinkItem) => Promise<boolean>;
  onClose: () => void;
}

/** One link on the page: its words, where it goes, its icon or picture, size and visibility. */
export function ItemDrawer({ open, item, theme, takenIds, onSave, onClose }: Props) {
  const formId = useId();
  // The footer's Save sits outside the form (the drawer pins it), so the form
  // tells it when to read as held: something is wrong, or a save is running.
  const [held, setHeld] = useState(true);
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      theme={theme}
      lead={
        <span className="qw-chip" aria-hidden="true">
          <LuLink />
        </span>
      }
      title={item ? `Edit ${item.title}` : "Add a link"}
      footer={
        <button
          type="submit"
          form={formId}
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={held || undefined}
        >
          <LuSave aria-hidden="true" /> Save link
        </button>
      }
    >
      {open && (
        <ItemForm
          key={item?.id ?? "new"}
          id={formId}
          item={item}
          theme={theme}
          takenIds={takenIds}
          onSave={onSave}
          onHeld={setHeld}
        />
      )}
    </DetailDrawer>
  );
}

function ItemForm({
  id,
  item,
  theme,
  takenIds,
  onSave,
  onHeld,
}: Omit<Props, "open" | "onClose"> & { id: string; onHeld: (held: boolean) => void }) {
  const idp = useId();
  const [title, setTitle] = useState(item?.title ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [subtitle, setSubtitle] = useState(item?.subtitle ?? "");
  const [icon, setIcon] = useState<LinkIcon | undefined>(item?.icon);
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [size, setSize] = useState<LinkItem["size"]>(item?.size ?? "full");
  const [visible, setVisible] = useState(item?.visible ?? true);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  const titleBad = !title.trim();
  const urlBad = !isAllowedLink(url);
  const imageBad = imageUrl.trim() !== "" && !isHttpsUrl(imageUrl.trim());
  const invalid = titleBad || urlBad || imageBad;
  const showTitleError = tried && titleBad;
  const showUrlError = urlBad && (tried || url.trim() !== "");
  useEffect(() => onHeld(invalid || busy), [invalid, busy, onHeld]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // The drawer is a portal inside the tab's own form: keep this submit to itself.
    e.stopPropagation();
    if (busy) return;
    if (invalid) {
      setTried(true);
      (titleBad ? titleRef : urlRef).current?.focus();
      return;
    }
    const picture = imageUrl.trim();
    const next: LinkItem = {
      id: item?.id ?? newId(title, takenIds),
      title: title.trim(),
      url: url.trim(),
      subtitle: subtitle.trim(),
      ...(icon && { icon }),
      ...(picture && { imageUrl: picture }),
      size,
      visible,
    };
    setBusy(true);
    try {
      await onSave(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id={id} className="lp-dform" noValidate onSubmit={submit} aria-busy={busy || undefined}>
      <div className="lp-dsec">
        <div className="lp-form-field lp-span">
          <div className="lp-label-row">
            <label htmlFor={`${idp}-title`} className="lp-label">
              Title
            </label>
            <Counter id={`${idp}-title-n`} n={title.length} max={LIMITS.title} />
          </div>
          <input
            ref={titleRef}
            id={`${idp}-title`}
            className="dash-field"
            value={title}
            maxLength={LIMITS.title}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={showTitleError || undefined}
            aria-describedby={`${idp}-title-n${showTitleError ? ` ${idp}-title-err` : ""}`}
          />
          {showTitleError && (
            <p id={`${idp}-title-err`} className="lp-field-error">
              Give the link a title.
            </p>
          )}
        </div>

        <div className="lp-form-field lp-span">
          <label htmlFor={`${idp}-url`} className="lp-label">
            Link
          </label>
          <input
            ref={urlRef}
            id={`${idp}-url`}
            className="dash-field"
            data-mono=""
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              const found = iconForUrl(e.target.value);
              if (found) setIcon(found);
            }}
            aria-invalid={showUrlError || undefined}
            aria-describedby={showUrlError ? `${idp}-url-err` : undefined}
          />
          {showUrlError && (
            <p id={`${idp}-url-err`} className="lp-field-error">
              {LINK_RULE}
            </p>
          )}
        </div>

        <div className="lp-form-field lp-span">
          <div className="lp-label-row">
            <label htmlFor={`${idp}-sub`} className="lp-label">
              Subtitle
            </label>
            <Counter id={`${idp}-sub-n`} n={subtitle.length} max={LIMITS.subtitle} />
          </div>
          <input
            id={`${idp}-sub`}
            className="dash-field"
            value={subtitle}
            maxLength={LIMITS.subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            aria-describedby={`${idp}-sub-n`}
          />
        </div>

        <div className="lp-form-field">
          <span id={`${idp}-icon`} className="lp-label">
            Icon
          </span>
          <CustomSelect
            value={icon ?? "link"}
            onChange={(v) => setIcon(v as LinkIcon)}
            options={ICON_OPTIONS}
            theme={theme}
            labelId={`${idp}-icon`}
          />
        </div>

        <div className="lp-form-field">
          <span id={`${idp}-size`} className="lp-label">
            Size
          </span>
          <div className="dash-pills" role="group" aria-labelledby={`${idp}-size`}>
            {SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                className="dash-pill"
                aria-pressed={size === s.value}
                onClick={() => setSize(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lp-form-field lp-span">
          <ImageUpload
            value={imageUrl}
            onChange={setImageUrl}
            label="Image (optional)"
            theme={theme}
          />
          {imageBad && <p className="lp-field-error">{PICTURE_RULE}</p>}
        </div>

        <div className="lp-span">
          <Switch label="Visible" checked={visible} onChange={setVisible} text="Visible" />
        </div>
      </div>
    </form>
  );
}
