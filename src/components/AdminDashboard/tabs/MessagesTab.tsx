import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  LuChevronRight,
  LuInbox,
  LuLock,
  LuMailCheck,
  LuMailWarning,
  LuMails,
} from "react-icons/lu";
import type { Message } from "@/types";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { MessageDrawer } from "./Messages/MessageDrawer";
import {
  FILTERS,
  FILTER_LABELS,
  STATUS_LABEL,
  STATUS_TONE,
  compareMessages,
  inFilter,
  matchesSearch,
  needsReply,
  snippet,
  statusOf,
  type MessageFilter,
  type MessageStatus,
  type SortKey,
} from "./Messages/messageView";
import {
  Kpi,
  initials,
  KpiRow,
  Pills,
  SearchBox,
  shortDate,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Messages/messages.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "from", label: "From", asc: "A to Z", desc: "Z to A" },
  { key: "status", label: "Status", asc: "new first", desc: "replied first" },
  { key: "date", label: "Received", asc: "oldest first", desc: "newest first" },
];

interface MessagesTabProps {
  theme: "light" | "dark";
  loading: boolean;
  /** Every message (the name is older than this tab's own search). */
  filteredMessages: Message[];
  onStatusChange: (
    messageId: string,
    status: MessageStatus,
    opts?: { quiet?: boolean },
  ) => Promise<void> | void;
  /** Deletes without asking; the tab asks first. */
  deleteMessage?: (messageId: string) => Promise<void>;
  isReadOnly?: boolean;
}

export const MessagesTab: React.FC<MessagesTabProps> = ({
  theme,
  loading,
  filteredMessages: messages,
  onStatusChange,
  deleteMessage,
  isReadOnly = false,
}) => {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const [filter, setFilter] = useState<MessageFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  // The public dashboard never searches what people wrote.
  const searched = useMemo(
    () => (isReadOnly ? messages : messages.filter((m) => matchesSearch(m, search))),
    [messages, search, isReadOnly],
  );
  const filtered = useMemo(() => searched.filter((m) => inFilter(m, filter)), [searched, filter]);

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareMessages,
    initial: { key: "date", dir: "desc" },
    startsAsc: ["from", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: MessageFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const fresh = messages.filter((m) => statusOf(m) === "new").length;
  const waiting = messages.filter(needsReply).length;
  const replied = messages.length - waiting;
  const count = (f: MessageFilter) => searched.filter((m) => inFilter(m, f)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && messages.length === 0;
  const open = messages.find((m) => m.$id === openId) ?? null;

  const openMessage = (m: Message) => {
    setOpenId(m.$id);
    // Opening is reading; no toast for that.
    if (statusOf(m) === "new") void onStatusChange(m.$id, "read", { quiet: true });
  };

  const remove = async (m: Message) => {
    if (!deleteMessage) return false;
    const who = m.name || m.email;
    const ok = await confirm({
      message: `Delete the message from ${who}?`,
      description: "This will permanently remove the message.",
      confirmLabel: "Delete message",
    });
    if (!ok) return false;
    try {
      await deleteMessage(m.$id);
      toast.success(`Deleted the message from ${who}.`);
      return true;
    } catch (err) {
      toast.error(
        `Couldn't delete the message: ${err instanceof Error ? err.message : "try again"}`,
      );
      return false;
    }
  };

  const lede = firstLoad
    ? "Loading messages…"
    : messages.length === 0
      ? "From the contact form"
      : waiting === 0
        ? "All answered"
        : `${waiting} waiting for a reply`;

  const statusChip = (status: MessageStatus) => (
    <span className="cw-status" data-tone={STATUS_TONE[status]}>
      <span className="sr-only">, status </span>
      {STATUS_LABEL[status]}
    </span>
  );
  const received = (m: Message) => (
    <span className="cw-date">
      <span className="sr-only">, received </span>
      {shortDate(m.$createdAt)}
    </span>
  );

  const rowBody = (m: Message) =>
    isReadOnly ? (
      <>
        <span className="cw-who">
          <span className="cw-avatar" aria-hidden="true">
            <LuLock />
          </span>
          <span className="cw-who-text">
            <span className="cw-name">Private message</span>
          </span>
        </span>
        {statusChip(statusOf(m))}
        {received(m)}
      </>
    ) : (
      <>
        <span className="cw-who">
          <span className="cw-avatar" aria-hidden="true">
            {initials(m.name)}
          </span>
          <span className="cw-who-text">
            <span className="cw-name">{m.name || m.email}</span>
            <span className="cw-meta ms-subject">
              <span className="sr-only">, subject </span>
              {m.subject || "No subject"}
            </span>
            {m.message && (
              <span className="cw-meta ms-snippet">
                <span className="sr-only">, </span>
                {snippet(m.message)}
              </span>
            )}
          </span>
        </span>
        {statusChip(statusOf(m))}
        {received(m)}
      </>
    );

  return (
    <div className="cw lp ms">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Messages</h1>
          <p className="cw-lede">{lede}</p>
        </div>
      </header>

      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {isReadOnly && (
        <p className="ms-private">
          <LuLock aria-hidden="true" />
          What people write stays private. Only the counts and dates show here.
        </p>
      )}

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuMails} label="Messages">
          {messages.length}
        </Kpi>
        <Kpi icon={LuInbox} label="New">
          {fresh}
        </Kpi>
        <Kpi icon={LuMailWarning} label="Needs reply" tone={waiting ? "warn" : undefined}>
          {waiting}
        </Kpi>
        <Kpi icon={LuMailCheck} label="Replied">
          {replied}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show messages"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        {!isReadOnly && (
          <SearchBox
            label="Search messages"
            value={search}
            onChange={changeSearch}
            placeholder="Name, email, subject or words in the message"
          />
        )}
        {sorting.bar}
      </div>

      {firstLoad ? (
        <div className="cw-list" aria-hidden="true" data-busy>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cw-skel" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="cw-empty">
          <span className="cw-empty-icon" aria-hidden="true">
            <LuInbox />
          </span>
          <p className="cw-empty-title">
            {messages.length === 0
              ? "No messages yet"
              : search
                ? "No messages match your search"
                : filter === "waiting"
                  ? "Nothing waiting for a reply"
                  : `No ${FILTER_LABELS[filter].toLowerCase()} messages`}
          </p>
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols ms-cols" role="group" aria-label="Sort messages">
              {sorting.head("from")}
              {sorting.head("status")}
              {sorting.head("date")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Messages">
              {pageItems.map((m) => (
                <li key={m.$id}>
                  {isReadOnly ? (
                    <div className="cw-row lp-row ms-row">{rowBody(m)}</div>
                  ) : (
                    <button
                      type="button"
                      className="cw-row lp-row ms-row"
                      data-new={statusOf(m) === "new" || undefined}
                      aria-haspopup="dialog"
                      onClick={() => openMessage(m)}
                    >
                      {rowBody(m)}
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            theme={theme}
          />
        </>
      )}

      {!isReadOnly && (
        <MessageDrawer
          message={open}
          theme={theme}
          onClose={() => setOpenId(null)}
          onStatus={(id, s) => void onStatusChange(id, s)}
          onDelete={deleteMessage ? remove : undefined}
        />
      )}
    </div>
  );
};
