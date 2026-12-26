import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { LuBell, LuContact, LuQrCode, LuShare } from "react-icons/lu";
import { getPublicLinksPage } from "@/services/api/linksPage";
import { trackEvent } from "@/utils/analytics/tracker";
import "../redesign.css";
import "../code/code.css";
import "./links.css";
import { sitePath } from "../base";
import { ThemeButton } from "../code/Header";
import { usePageEdges } from "../code/usePageEdges";
import PageMeta from "../PageMeta";
import { PAGES, plainDescription } from "../seo";
import { RdModeContext, useRdTheme, type ThemePref } from "../shared";
import { BlogBlock, MessageBlock, WebsiteBlock } from "./LinkBlocks";
import { LinkCards, LinkList } from "./LinkCards";
import { LinksProfile, LinksProfileSkeleton } from "./LinksHeader";
import { MessageSheet } from "./MessageSheet";
import { LINKS_URL, ShareSheet } from "./ShareSheet";
import { SubscribeSheet } from "./SubscribeSheet";
import { downloadVCard } from "./vcard";
import { DEFAULT_LINKS_PAGE, isAllowedLink, type LinkItem, type LinkSection } from "./model";

type Click = (e: MouseEvent<HTMLButtonElement>) => void;

/** What the page's buttons do. Each gets the click, so a sheet knows its opener. */
type LinkActions = {
  onSubscribe: Click;
  /** Top bar: the phone's own share sheet when there is one, else ours. */
  onShare: Click;
  /** Footer: always our sheet, because it holds the QR code. */
  onQr: Click;
  onMessage: Click;
  onSaveContact: Click;
};

type SheetName = "subscribe" | "message" | "share";

/** How long the header waits for the saved page before showing the starting one. */
const HEADER_WAIT_MS = 2500;
/** How long a toast stays up. */
const TOAST_MS = 3000;

const tap = (id: string) => trackEvent("link_tap", id);

/**
 * The items a visitor can use. The server checks items when they are saved,
 * but a hand-edited row can still hold anything: skip items without a title
 * and an allowed link, hidden ones, and repeated ids.
 */
function shownItems(items: unknown): LinkItem[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const kept = items.filter((raw: unknown): raw is LinkItem => {
    if (!raw || typeof raw !== "object") return false;
    const item = raw as Partial<LinkItem>;
    const ok =
      typeof item.id === "string" &&
      !seen.has(item.id) &&
      typeof item.title === "string" &&
      item.title.trim() !== "" &&
      typeof item.url === "string" &&
      isAllowedLink(item.url) &&
      item.visible !== false;
    if (ok) seen.add(item.id as string);
    return ok;
  });
  // A subtitle that isn't text would make React throw, so it shows as none.
  return kept.map((item) => (typeof item.subtitle === "string" ? item : { ...item, subtitle: "" }));
}

function Section({
  section,
  featuredId,
  actions,
}: {
  section: LinkSection;
  featuredId: string | null;
  actions: LinkActions;
}) {
  if (section.kind === "block") {
    if (section.block === "message")
      return <MessageBlock title={section.title} onMessage={actions.onMessage} />;
    if (section.block === "blog") return <BlogBlock title={section.title} />;
    if (section.block === "website") return <WebsiteBlock title={section.title} />;
    return null;
  }
  const items = shownItems(section.items);
  if (!items.length) return null;
  const list = section.layout === "list";
  // The built-in Socials section sits under her bio without a heading.
  const heading = section.id !== "socials" && section.title;
  return (
    <section className="lk-block">
      {heading && <h2 className="lk-h2">{heading}</h2>}
      {list ? (
        <LinkList items={items} onTap={tap} />
      ) : (
        <LinkCards items={items} featuredId={featuredId} onTap={tap} />
      )}
    </section>
  );
}

function TopBar({
  resolved,
  choose,
  actions,
}: {
  resolved: ThemePref;
  choose: (next: ThemePref) => void;
  actions: LinkActions;
}) {
  return (
    <header className="lk-top">
      <ThemeButton resolved={resolved} choose={choose} />
      <div className="lk-top-end">
        <button
          type="button"
          className="rd-btn rd-btn-primary lk-sub"
          onClick={actions.onSubscribe}
        >
          <LuBell aria-hidden="true" focusable="false" />
          Subscribe
        </button>
        <button
          type="button"
          className="lk-iconbtn"
          onClick={actions.onShare}
          aria-label="Share my links"
          title="Share my links"
        >
          <LuShare aria-hidden="true" focusable="false" />
        </button>
      </div>
    </header>
  );
}

function Footer({ actions }: { actions: LinkActions }) {
  return (
    <footer className="lk-foot">
      <div className="lk-foot-actions">
        <button type="button" className="rd-btn rd-btn-secondary" onClick={actions.onSaveContact}>
          <LuContact aria-hidden="true" focusable="false" />
          Save contact
        </button>
        <button type="button" className="rd-btn rd-btn-secondary" onClick={actions.onQr}>
          <LuQrCode aria-hidden="true" focusable="false" />
          QR code
        </button>
      </div>
      <p className="lk-tiny">
        <Link to={sitePath()}>oceaniccoder.dev</Link>
        <span aria-hidden="true"> · </span>
        <Link to={sitePath("privacy")}>Privacy</Link>
      </p>
    </footer>
  );
}

/** oceaniccoder.dev/links: her link-in-bio page, outside the site's header and footer. */
export default function LinksPage() {
  const { resolved, choose } = useRdTheme();
  const pageRef = usePageEdges(resolved);
  // The starting content shows at once and stays if the saved page can't be read.
  const [page, setPage] = useState(DEFAULT_LINKS_PAGE);
  // The header (photo, name, bio) waits for the saved page, or HEADER_WAIT_MS,
  // so a saved hero header never jumps in over the round one. A page that
  // arrives later still replaces the starting one.
  const [headerReady, setHeaderReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const wait = window.setTimeout(() => setHeaderReady(true), HEADER_WAIT_MS);
    getPublicLinksPage()
      .then((saved) => {
        if (alive) setPage(saved);
      })
      .catch(() => {
        /* keep the starting content */
      })
      .finally(() => {
        if (!alive) return;
        window.clearTimeout(wait);
        setHeaderReady(true);
      });
    return () => {
      alive = false;
      window.clearTimeout(wait);
    };
  }, []);

  const [sheet, setSheet] = useState<SheetName | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const openSheet = (name: SheetName, from: HTMLElement) => {
    opener.current = from;
    setSheet(name);
  };
  const closeSheet = useCallback(() => setSheet(null), []);

  // A quiet toast is only seen: the sheet that raised it has already said it.
  const [toast, setToast] = useState<{ text: string; key: number; quiet: boolean } | null>(null);
  const showToast = useCallback(
    (text: string, quiet = false) => setToast({ text, key: Date.now(), quiet }),
    [],
  );
  const showQuietToast = useCallback((text: string) => showToast(text, true), [showToast]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [toast]);

  const actions: LinkActions = {
    onSubscribe: (e) => openSheet("subscribe", e.currentTarget),
    onMessage: (e) => openSheet("message", e.currentTarget),
    onQr: (e) => openSheet("share", e.currentTarget),
    onShare: async (e) => {
      const from = e.currentTarget;
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ url: LINKS_URL });
          return;
        } catch (err) {
          // The visitor closed the share sheet: nothing more to do.
          if ((err as { name?: string } | null)?.name === "AbortError") return;
        }
      }
      openSheet("share", from);
    },
    onSaveContact: () => downloadVCard(),
  };
  const header = page.header ?? DEFAULT_LINKS_PAGE.header;
  const sections = Array.isArray(page.sections) ? page.sections : [];
  const seen = new Set<string>();
  const shown = sections.filter((s) => {
    if (!s || typeof s !== "object" || s.visible === false || seen.has(s.id)) return false;
    // A title that isn't text would make React throw: leave the section out.
    if (typeof s.title !== "string") return false;
    seen.add(s.id);
    return true;
  });
  const bio = typeof page.bio === "string" ? page.bio : "";

  return (
    <RdModeContext.Provider value={resolved}>
      <div ref={pageRef} className="rd code lk-page" data-niche="code" data-mode={resolved}>
        <PageMeta
          {...PAGES.links}
          description={bio.trim() ? plainDescription(bio) : PAGES.links.description}
        />
        <div className="lk" data-header={headerReady ? header.style : "round"} inert={!!sheet}>
          <TopBar resolved={resolved} choose={choose} actions={actions} />
          <main id="rd-main" tabIndex={-1}>
            {headerReady ? <LinksProfile header={header} bio={bio} /> : <LinksProfileSkeleton />}
            {shown.map((section) => (
              <Section
                key={section.id}
                section={section}
                featuredId={page.featuredId ?? null}
                actions={actions}
              />
            ))}
          </main>
          <Footer actions={actions} />
        </div>
        {sheet === "subscribe" && <SubscribeSheet opener={opener.current} onClose={closeSheet} />}
        {sheet === "message" && (
          <MessageSheet
            opener={opener.current}
            onClose={closeSheet}
            onSent={() => {
              closeSheet();
              showToast("Message sent. I'll reply by email.");
            }}
          />
        )}
        {sheet === "share" && (
          <ShareSheet opener={opener.current} onClose={closeSheet} onToast={showQuietToast} />
        )}
        <div className="lk-toast-region" role="status" aria-live="polite" aria-atomic="true">
          {toast && (
            <p key={toast.key} className="lk-toast" aria-hidden={toast.quiet || undefined}>
              {toast.text}
            </p>
          )}
        </div>
      </div>
    </RdModeContext.Provider>
  );
}
