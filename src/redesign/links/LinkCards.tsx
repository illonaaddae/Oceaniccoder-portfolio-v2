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

/** An item's icon tile: her photo when she uploaded one, else the icon. */
function Tile({ item }: { item: LinkItem }) {
  return (
    <span className="lk-tile" aria-hidden="true">
      {isHttps(item.imageUrl) ? (
        <img src={item.imageUrl} alt="" loading="lazy" decoding="async" />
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

/** Consecutive half-width items pair up side by side; the rest stack. */
function rows(items: LinkItem[]): LinkItem[][] {
  const out: LinkItem[][] = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (item.size === "half" && last?.length === 1 && last[0].size === "half") last.push(item);
    else out.push([item]);
  }
  return out;
}

/** A section's items as cards. */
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
    <div className="lk-cards">
      {rows(items).map((row) =>
        row[0].size === "half" ? (
          <div className="lk-pair" key={row[0].id}>
            {row.map((item) => (
              <LinkCard key={item.id} item={item} onTap={onTap} />
            ))}
          </div>
        ) : (
          <LinkCard
            key={row[0].id}
            item={row[0]}
            featured={row[0].id === featuredId}
            onTap={onTap}
          />
        ),
      )}
    </div>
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
