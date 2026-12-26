import { useEffect, useState } from "react";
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
import { LinksProfile } from "./LinksHeader";
import { DEFAULT_LINKS_PAGE, isAllowedLink, type LinkItem, type LinkSection } from "./model";

/** What the page's buttons do. The sheets and the contact card come in Task 5. */
type LinkActions = {
  onSubscribe: () => void;
  onShare: () => void;
  onMessage: () => void;
  onSaveContact: () => void;
};

const noop = () => {};
const NO_ACTIONS: LinkActions = {
  onSubscribe: noop,
  onShare: noop,
  onMessage: noop,
  onSaveContact: noop,
};

const tap = (id: string) => trackEvent("link_tap", id);

/**
 * The items a visitor can use. The server checks items when they are saved,
 * but a hand-edited row can still hold anything: skip items without a title
 * and an allowed link, hidden ones, and repeated ids.
 */
function shownItems(items: unknown): LinkItem[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  return items.filter((raw: unknown): raw is LinkItem => {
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
        <button type="button" className="rd-btn rd-btn-secondary" onClick={actions.onShare}>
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
  useEffect(() => {
    let alive = true;
    getPublicLinksPage()
      .then((saved) => {
        if (alive) setPage(saved);
      })
      .catch(() => {
        /* keep the starting content */
      });
    return () => {
      alive = false;
    };
  }, []);

  const actions = NO_ACTIONS;
  const header = page.header ?? DEFAULT_LINKS_PAGE.header;
  const sections = Array.isArray(page.sections) ? page.sections : [];
  const seen = new Set<string>();
  const shown = sections.filter((s) => {
    if (!s || typeof s !== "object" || s.visible === false || seen.has(s.id)) return false;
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
        <div className="lk" data-header={header.style}>
          <TopBar resolved={resolved} choose={choose} actions={actions} />
          <main id="rd-main" tabIndex={-1}>
            <LinksProfile header={header} bio={bio} />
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
      </div>
    </RdModeContext.Provider>
  );
}
