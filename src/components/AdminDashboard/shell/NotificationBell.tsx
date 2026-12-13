import React, { useEffect, useId, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { Link, useSearchParams } from "react-router-dom";
import {
  LuBell,
  LuBriefcase,
  LuCalendar,
  LuChevronRight,
  LuInbox,
  LuMessageSquare,
} from "react-icons/lu";
import { formatRelativeTime } from "@/utils/formatters";
import type { NotificationItem } from "../useNotifications";
import { tabSearch } from "./useTabParam";

const TYPE: Record<NotificationItem["type"], { icon: IconType; word: string }> = {
  message: { icon: LuInbox, word: "Message" },
  booking: { icon: LuCalendar, word: "Booking" },
  inquiry: { icon: LuBriefcase, word: "Brief" },
  comment: { icon: LuMessageSquare, word: "Comment" },
};

const SHOWN = 10;

/**
 * The bell in the dashboard's top bar: what's waiting (new messages and
 * briefs, pending bookings, comments to approve), each a link to its tab.
 * A disclosure, not a menu: Tab moves through the links, Escape or a click
 * outside closes it and focus goes back to the bell.
 */
export function NotificationBell({ items }: { items: NotificationItem[] }) {
  const [open, setOpen] = useState(false);
  const [params] = useSearchParams();
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const count = items.length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!wrap.current?.contains(e.target as globalThis.Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      const inside = wrap.current?.contains(document.activeElement);
      setOpen(false);
      if (inside) btn.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Tabbing past the panel closes it, so it never sits over what's focused.
  const onBlur = (e: React.FocusEvent) => {
    if (open && !wrap.current?.contains(e.relatedTarget as globalThis.Node | null)) setOpen(false);
  };

  // A link closes the panel it sits in; land on the page, not on <body>.
  const go = () => {
    setOpen(false);
    requestAnimationFrame(() => document.getElementById("dash-main")?.focus());
  };

  const label = count === 0 ? "Notifications, none new" : `Notifications, ${count} new`;

  return (
    <div className="nb" ref={wrap} onBlur={onBlur}>
      <button
        ref={btn}
        type="button"
        className="nb-btn"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        <LuBell aria-hidden="true" />
        {count > 0 && (
          <span className="nb-count" aria-hidden="true">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      <div
        id={panelId}
        className="nb-panel"
        role="group"
        aria-labelledby={`${panelId}-t`}
        hidden={!open}
      >
        <div className="nb-head">
          <p className="nb-title" id={`${panelId}-t`}>
            Notifications
          </p>
          <span className="nb-sub">{count === 0 ? "All clear" : `${count} new`}</span>
        </div>
        {count === 0 ? (
          <p className="nb-empty">
            <LuBell aria-hidden="true" />
            Nothing waiting. New messages, briefs, bookings and comments show up here.
          </p>
        ) : (
          // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
          <ul role="list" className="nb-list">
            {items.slice(0, SHOWN).map((it) => {
              const { icon: Icon, word } = TYPE[it.type];
              return (
                <li key={it.id}>
                  <Link to={{ search: tabSearch(params, it.tab) }} className="nb-item" onClick={go}>
                    <span className="nb-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="nb-text">
                      <span className="nb-kind">{word}</span>
                      <span className="nb-label">{it.label}</span>
                      {it.sublabel && <span className="nb-sublabel">{it.sublabel}</span>}
                    </span>
                    {it.time && !Number.isNaN(Date.parse(it.time)) ? (
                      <time className="nb-time" dateTime={it.time}>
                        {formatRelativeTime(it.time)}
                      </time>
                    ) : (
                      <span />
                    )}
                    <LuChevronRight className="nb-go" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {count > SHOWN && <p className="nb-more">And {count - SHOWN} more in their tabs.</p>}
      </div>
    </div>
  );
}
