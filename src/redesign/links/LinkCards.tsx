import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuChevronRight } from "react-icons/lu";
import { LinkGlyph } from "./linkIcons";
import type { LinkItem } from "./model";

type OnTap = (id: string) => void;

/**
 * Where an item goes: a path on this site stays in the app, mailto opens the
 * mail app, anything else (https) opens in a new tab.
 */
function ItemLink({
  item,
  className,
  onTap,
  children,
}: {
  item: LinkItem;
  className: string;
  onTap: OnTap;
  children: ReactNode;
}) {
  const tap = () => onTap(item.id);
  if (item.url.startsWith("/"))
    return (
      <Link to={item.url} className={className} onClick={tap}>
        {children}
      </Link>
    );
  if (/^mailto:/i.test(item.url))
    return (
      <a href={item.url} className={className} onClick={tap}>
        {children}
      </a>
    );
  return (
    <a
      href={item.url}
      className={className}
      onClick={tap}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

const isHttps = (value: unknown): value is string =>
  typeof value === "string" && /^https:\/\//i.test(value);

/** The tile's size in CSS pixels (links.css .lk-tile): smaller on half cards. */
const TILE_PX = { full: 46, half: 40 } as const;

/** An item's icon tile: her photo when she uploaded one, else the icon. */
function Tile({ item }: { item: LinkItem }) {
  const px = item.size === "half" ? TILE_PX.half : TILE_PX.full;
  return (
    <span className="lk-tile" aria-hidden="true">
      {isHttps(item.imageUrl) ? (
        <img src={item.imageUrl} alt="" width={px} height={px} loading="lazy" decoding="async" />
      ) : (
        <LinkGlyph name={item.icon} />
      )}
    </span>
  );
}

/** One card: icon tile, title, the line under it, and an arrow. */
export function LinkCard({
  item,
  featured = false,
  onTap,
}: {
  item: LinkItem;
  featured?: boolean;
  onTap: OnTap;
}) {
  const half = item.size === "half";
  const className = ["lk-card", featured && "lk-card-featured", half && "lk-card-half"]
    .filter(Boolean)
    .join(" ");
  return (
    <ItemLink item={item} className={className} onTap={onTap}>
      <Tile item={item} />
      <span className="lk-card-text">
        <span className="lk-card-title">{item.title}</span>
        {/* A space, so screen readers don't run the two lines together. */}{" "}
        {item.subtitle && <span className="lk-card-sub">{item.subtitle}</span>}
      </span>
      {!half && <LuArrowUpRight className="lk-go" aria-hidden="true" focusable="false" />}
    </ItemLink>
  );
}

/**
 * A section's items as cards, in a list like LinkList. The list is a
 * two-column grid: a full card spans both columns and a half card takes one,
 * so consecutive half cards sit side by side and the rest stack.
 */
export function LinkCards({
  items,
  featuredId,
  onTap,
}: {
  items: LinkItem[];
  featuredId: string | null;
  onTap: OnTap;
}) {
  return (
    <ul className="lk-cards">
      {items.map((item) => {
        const half = item.size === "half";
        return (
          <li key={item.id} className={half ? "lk-cell lk-cell-half" : "lk-cell"}>
            <LinkCard item={item} featured={!half && item.id === featuredId} onTap={onTap} />
          </li>
        );
      })}
    </ul>
  );
}

/** A section's items as a hairline list (the More section). */
export function LinkList({ items, onTap }: { items: LinkItem[]; onTap: OnTap }) {
  return (
    <ul className="lk-list">
      {items.map((item) => (
        <li key={item.id}>
          <ItemLink item={item} className="lk-row" onTap={onTap}>
            <span className="lk-row-icon">
              <LinkGlyph name={item.icon} />
            </span>
            <span className="lk-row-title">{item.title}</span>
            <LuChevronRight className="lk-go" aria-hidden="true" focusable="false" />
          </ItemLink>
        </li>
      ))}
    </ul>
  );
}
