// Admin → Links: the public /links page (link in bio). Admin only: the
// read-only dashboard hides it (PRIVATE_TABS) and TabContentExtra never
// renders it there; /api/manage refuses anyone without the admin role.
import { useId, useMemo } from "react";
import type { IconType } from "react-icons";
import {
  LuExternalLink,
  LuImage,
  LuLayoutList,
  LuPenLine,
  LuRotateCcw,
  LuSave,
  LuShare2,
  LuStar,
  LuTriangleAlert,
} from "react-icons/lu";
import { PERSON } from "@/redesign/data";
import { LinkGlyph } from "@/redesign/links/linkIcons";
import { isHttpsUrl, type LinkHeader } from "@/redesign/links/model";
import { CustomSelect } from "@/components/ui/CustomSelect";
import ImageUpload from "../../ImageUpload";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import { useLeaveGuard } from "../../shell/leaveGuard";
import { RefreshButton } from "../shared/listKit";
import { Counter } from "./controls";
import { LIMITS } from "./pageEdits";
import { SectionList } from "./SectionList";
import { SourceLinks } from "./SourceLinks";
import { useLinkTaps } from "./useLinkTaps";
import { useLinksPage } from "./useLinksPage";
import "../Overview/overview.css";
import "../shared/listPage.css";
import "./links.css";

const STYLES: { value: LinkHeader["style"]; label: string }[] = [
  { value: "round", label: "Round photo" },
  { value: "hero", label: "Photo hero" },
];
const PHOTO_RULE = "Use a photo link that starts with https://";

function PanelHead({ id, icon: Icon, title }: { id: string; icon: IconType; title: string }) {
  return (
    <div className="ov-ph">
      <span className="ov-chip" aria-hidden="true">
        <Icon />
      </span>
      <h2 id={id} className="ov-ph-title">
        {title}
      </h2>
    </div>
  );
}

export default function LinksTab({ theme }: { theme: "light" | "dark" }) {
  const state = useLinksPage();
  const { taps } = useLinkTaps();
  const confirm = useConfirmOrNative();
  const idp = useId();
  const { page } = state;

  const photoUrl = page?.header.photoUrl ?? "";
  const photoBad = photoUrl.trim() !== "" && !isHttpsUrl(photoUrl.trim());
  const held = !state.dirty || state.saving || photoBad;

  // Every visible item, for the big dark card; the current one stays listed.
  const featuredOptions = useMemo(() => {
    if (!page) return [];
    const items = page.sections.flatMap((s) =>
      s.kind === "section"
        ? s.items
            .filter((i) => i.visible || i.id === page.featuredId)
            .map((i) => ({
              value: i.id,
              label: i.visible ? i.title : `${i.title} (hidden)`,
              icon: <LinkGlyph name={i.icon} />,
              meta: s.title,
            }))
        : [],
    );
    return [{ value: "", label: "None" }, ...items];
  }, [page]);

  // Switching tabs inside the dashboard asks while changes are unsaved.
  useLeaveGuard(state.dirty, async () =>
    Boolean(
      await confirm({
        message: "Leave without saving?",
        description: "Your unsaved changes to the links page will be lost.",
        confirmLabel: "Leave",
        cancelLabel: "Keep editing",
      }),
    ),
  );

  const startFromDefaults = async () => {
    if (state.saving) return;
    if (
      state.dirty &&
      !(await confirm({
        message: "Replace your changes with the starting links?",
        description: "Your unsaved changes to the links page will be lost.",
        confirmLabel: "Use the starting links",
        cancelLabel: "Keep editing",
      }))
    )
      return;
    await state.useStarting();
  };

  const refresh = async () => {
    if (state.dirty && !(await confirm(DISCARD))) return;
    await state.reload();
  };

  const setHeader = (patch: Partial<LinkHeader>) =>
    state.update((p) => ({ ...p, header: { ...p.header, ...patch } }));

  return (
    <div className="cw lp lk lt-page">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Links</h1>
        </div>
        <div className="cw-head-actions">
          <RefreshButton loading={state.loading} onRefresh={() => void refresh()} />
          <a
            className="rd-btn rd-btn-secondary cw-btn"
            href="/links"
            target="_blank"
            rel="noopener noreferrer"
          >
            <LuExternalLink aria-hidden="true" /> View page
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </header>

      {state.error ? (
        <div className="lt-error" role="alert">
          <LuTriangleAlert aria-hidden="true" />
          <p>{state.error}</p>
          <button
            type="button"
            className="rd-btn rd-btn-secondary cw-btn"
            onClick={() => void state.reload()}
          >
            <LuRotateCcw aria-hidden="true" /> Retry
          </button>
        </div>
      ) : !page ? (
        <div className="lt-panels" aria-hidden="true" data-busy>
          <span className="cw-skel lt-skel" />
          <span className="cw-skel lt-skel" />
        </div>
      ) : (
        <form
          className="lt-panels"
          noValidate
          aria-label="Links page"
          onSubmit={(e) => {
            e.preventDefault();
            if (!held) void state.save();
          }}
        >
          {!state.rowId && (
            <div className="lp-banner lt-banner" role="status">
              <LuTriangleAlert aria-hidden="true" />
              <p>Your page shows the starting links.</p>
              <button
                type="button"
                className="rd-btn rd-btn-primary cw-btn"
                aria-disabled={state.saving || undefined}
                onClick={() => void startFromDefaults()}
              >
                Use the starting links
              </button>
            </div>
          )}

          {/* Two columns on a wide tab (links.css): the page's words and look
              on the left, its sections and share links on the right. */}
          <div className="lt-col">
            <section className="ov-panel" aria-labelledby={`${idp}-head`}>
              <PanelHead id={`${idp}-head`} icon={LuImage} title="Header" />
              <div className="lt-header">
                <div className="lp-form-field lt-style">
                  <span id={`${idp}-style`} className="lp-label">
                    Header style
                  </span>
                  <CustomSelect
                    value={page.header.style}
                    onChange={(v) => setHeader({ style: v as LinkHeader["style"] })}
                    options={STYLES}
                    theme={theme}
                    labelId={`${idp}-style`}
                  />
                </div>
                <div className="lt-photo">
                  <img
                    className="lt-photo-now"
                    data-style={page.header.style}
                    src={photoUrl && !photoBad ? photoUrl.trim() : PERSON.photos.headshot}
                    alt={photoUrl ? "Header photo" : "Header photo: your site headshot"}
                  />
                  <div className="lt-photo-edit">
                    <ImageUpload
                      value={photoUrl}
                      onChange={(url) => setHeader({ photoUrl: url })}
                      label="Header photo"
                      theme={theme}
                      maxSizeMB={10}
                    />
                    {photoBad && <p className="lp-field-error">{PHOTO_RULE}</p>}
                    {photoUrl && (
                      <button
                        type="button"
                        className="rd-btn rd-btn-secondary cw-btn"
                        onClick={() => setHeader({ photoUrl: "" })}
                      >
                        Use my site headshot
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="ov-panel" aria-labelledby={`${idp}-bio-h`}>
              <PanelHead id={`${idp}-bio-h`} icon={LuPenLine} title="Bio" />
              <div className="lp-form-field">
                <div className="lp-label-row">
                  <label htmlFor={`${idp}-bio`} className="lp-label">
                    Bio
                  </label>
                  <Counter id={`${idp}-bio-n`} n={page.bio.length} max={LIMITS.bio} />
                </div>
                <textarea
                  id={`${idp}-bio`}
                  className="dash-field lp-textarea"
                  rows={4}
                  value={page.bio}
                  maxLength={LIMITS.bio}
                  aria-describedby={`${idp}-bio-n`}
                  onChange={(e) => {
                    const bio = e.target.value;
                    state.update((p) => ({ ...p, bio }));
                  }}
                />
              </div>
            </section>

            <section className="ov-panel" aria-labelledby={`${idp}-feat-h`}>
              <PanelHead id={`${idp}-feat-h`} icon={LuStar} title="Featured" />
              <div className="lp-form-field lt-style">
                <span id={`${idp}-feat`} className="lp-label">
                  Big dark card
                </span>
                <CustomSelect
                  value={page.featuredId ?? ""}
                  onChange={(v) => state.update((p) => ({ ...p, featuredId: v || null }))}
                  options={featuredOptions}
                  theme={theme}
                  labelId={`${idp}-feat`}
                />
              </div>
            </section>
          </div>
          <div className="lt-col">
            <section className="ov-panel" aria-labelledby={`${idp}-sec-h`}>
              <PanelHead id={`${idp}-sec-h`} icon={LuLayoutList} title="Sections" />
              <SectionList state={state} page={page} theme={theme} taps={taps} />
            </section>

            <section className="ov-panel" aria-labelledby={`${idp}-src-h`}>
              <PanelHead id={`${idp}-src-h`} icon={LuShare2} title="Per-platform links" />
              <SourceLinks />
            </section>
          </div>

          <div className="lt-bar">
            <p className="lt-bar-note" role="status">
              {state.saving ? "Saving…" : state.dirty ? "Unsaved changes" : ""}
            </p>
            <button
              type="submit"
              className="rd-btn rd-btn-primary cw-btn"
              aria-disabled={held || undefined}
              aria-busy={state.saving || undefined}
            >
              <LuSave aria-hidden="true" />
              {state.saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
