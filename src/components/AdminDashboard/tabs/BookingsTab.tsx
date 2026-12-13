import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LuCalendar,
  LuCalendarCheck,
  LuCalendarClock,
  LuCalendarX,
  LuChevronRight,
} from "react-icons/lu";
import { getBookings, updateBookingStatus, deleteBooking } from "@/services/api/bookings";
import type { Booking } from "@/services/api/bookings";
import { Pagination } from "@/components/common/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { BookingDrawer } from "./Bookings/BookingDrawer";
import {
  FILTERS,
  FILTER_LABELS,
  STATUS_LABEL,
  STATUS_TONE,
  callDay,
  compareBookings,
  inFilter,
  matchesSearch,
  meetingOf,
  nextCall,
  statusOf,
  todayKey,
  type BookingFilter,
  type BookingStatus,
  type SortKey,
} from "./Bookings/bookingView";
import {
  Alert,
  Kpi,
  KpiRow,
  Pills,
  RefreshButton,
  SearchBox,
  initials,
  shortDate,
  useDebounced,
  useListSort,
  type SortCol,
} from "./shared/listKit";
import "./Bookings/bookings.css";

const PAGE_SIZE = 12;

const COLS: SortCol<SortKey>[] = [
  { key: "who", label: "Who", asc: "A to Z", desc: "Z to A" },
  { key: "call", label: "Call", asc: "soonest first", desc: "latest first" },
  { key: "status", label: "Status", asc: "pending first", desc: "cancelled first" },
  { key: "booked", label: "Booked", asc: "oldest first", desc: "newest first" },
];

interface BookingsTabProps {
  theme: "light" | "dark";
}

export const BookingsTab: React.FC<BookingsTabProps> = ({ theme }) => {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<BookingFilter>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setBookings(await getBookings());
      setError("");
    } catch {
      // A quiet refresh keeps what's on screen; only a requested load says so.
      if (!silent) setError("Couldn't load bookings. Refresh to try again.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // New bookings arrive while the tab is open.
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(true), 30_000);
    return () => clearInterval(id);
  }, [load]);

  const today = todayKey();
  const searched = useMemo(
    () => bookings.filter((b) => matchesSearch(b, search)),
    [bookings, search],
  );
  const filtered = useMemo(
    () => searched.filter((b) => inFilter(b, filter, today)),
    [searched, filter, today],
  );

  const toFirstPage = useRef<() => void>(() => {});
  const sorting = useListSort({
    rows: filtered,
    cols: COLS,
    compare: compareBookings,
    initial: { key: "booked", dir: "desc" },
    startsAsc: ["who", "call", "status"],
    onChange: useCallback(() => toFirstPage.current(), []),
    theme,
  });
  const shown = sorting.list;
  const { page, setPage, pageItems, totalItems } = usePagination(shown, PAGE_SIZE);
  toFirstPage.current = () => setPage(1);

  const changeFilter = (f: BookingFilter) => {
    setFilter(f);
    setPage(1);
  };
  const changeSearch = (v: string) => {
    setSearch(v);
    setPage(1);
  };

  const countOf = (s: BookingStatus) => bookings.filter((b) => statusOf(b) === s).length;
  const pending = countOf("pending");
  const count = (f: BookingFilter) => searched.filter((b) => inFilter(b, f, today)).length;
  const narrowed = filter !== "all" || search.trim() !== "";
  const shownCount = useDebounced(narrowed ? `${shown.length} shown.` : "", 700);
  const firstLoad = loading && bookings.length === 0;
  const open = bookings.find((b) => b.$id === openId) ?? null;
  const next = nextCall(bookings, today);

  const lede = firstLoad
    ? "Loading bookings…"
    : pending > 0
      ? `${pending} waiting for an answer`
      : next
        ? `Next call: ${callDay(next.preferredDate)}, ${next.preferredTime}`
        : "No calls coming up";

  const setStatus = async (b: Booking, status: "confirmed" | "cancelled") => {
    if (!b.$id) return;
    setBusy(true);
    try {
      await updateBookingStatus(b.$id, status);
      setBookings((prev) => prev.map((x) => (x.$id === b.$id ? { ...x, status } : x)));
      const verb =
        status === "confirmed"
          ? "Accepted"
          : statusOf(b) === "confirmed"
            ? "Cancelled"
            : "Declined";
      toast.success(`${verb} ${b.name}'s booking.`);
    } catch {
      toast.error("Couldn't change the booking. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b: Booking) => {
    if (!b.$id) return;
    const ok = await confirm({
      message: `Delete ${b.name}'s booking?`,
      description: "This will permanently remove the booking.",
      confirmLabel: "Delete booking",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteBooking(b.$id);
      setBookings((prev) => prev.filter((x) => x.$id !== b.$id));
      setOpenId(null);
      toast.success(`Deleted ${b.name}'s booking.`);
    } catch {
      toast.error("Couldn't delete the booking. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cw lp bd">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Bookings</h1>
          <p className="cw-lede">{lede}</p>
        </div>
        <div className="cw-head-actions">
          <RefreshButton loading={loading} onRefresh={() => void load()} />
        </div>
      </header>

      <p className="sr-only" role="status">
        {sorting.status}
      </p>
      <p className="sr-only" role="status">
        {shownCount}
      </p>

      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}

      <KpiRow loading={firstLoad}>
        <Kpi icon={LuCalendar} label="Bookings">
          {bookings.length}
        </Kpi>
        <Kpi icon={LuCalendarClock} label="Pending" tone={pending ? "warn" : undefined}>
          {pending}
        </Kpi>
        <Kpi icon={LuCalendarCheck} label="Confirmed">
          {countOf("confirmed")}
        </Kpi>
        <Kpi icon={LuCalendarX} label="Cancelled">
          {countOf("cancelled")}
        </Kpi>
      </KpiRow>

      <Pills
        label="Show bookings"
        pills={FILTERS.map((f) => ({ key: f, label: FILTER_LABELS[f], n: count(f) }))}
        value={filter}
        onChange={changeFilter}
      />

      <div className="lp-tools">
        <SearchBox
          label="Search bookings"
          value={search}
          onChange={changeSearch}
          placeholder="Name, email, phone, call type or message"
        />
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
            <LuCalendar />
          </span>
          <p className="cw-empty-title">
            {bookings.length === 0
              ? "No bookings yet"
              : search
                ? "No bookings match your search"
                : filter === "upcoming"
                  ? "No calls coming up"
                  : `No ${FILTER_LABELS[filter].toLowerCase()} bookings`}
          </p>
          {bookings.length === 0 && (
            <p className="lp-hint">Calls booked on the site&rsquo;s Book page show here.</p>
          )}
        </div>
      ) : (
        <>
          <div className="cw-list">
            <div className="cw-cols lp-cols bd-cols" role="group" aria-label="Sort bookings">
              {sorting.head("who")}
              {sorting.head("call")}
              {sorting.head("status")}
              {sorting.head("booked")}
            </div>
            {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none */}
            <ul role="list" aria-label="Bookings">
              {pageItems.map((b) => {
                const status = statusOf(b);
                const when = `${callDay(b.preferredDate)}, ${b.preferredTime}`;
                return (
                  <li key={b.$id}>
                    <button
                      type="button"
                      className="cw-row lp-row bd-row"
                      data-new={status === "pending" || undefined}
                      data-past={(b.preferredDate ?? "") < today || undefined}
                      aria-haspopup="dialog"
                      onClick={() => setOpenId(b.$id ?? null)}
                    >
                      <span className="cw-who">
                        <span className="cw-avatar" aria-hidden="true">
                          {initials(b.name)}
                        </span>
                        <span className="cw-who-text">
                          <span className="cw-name">{b.name}</span>
                          <span className="cw-meta">
                            <span className="sr-only">, </span>
                            {meetingOf(b).label}
                          </span>
                          {/* Phones have no Call column: the time gets its own line. */}
                          <span className="cw-meta lp-phone bd-phone-when">
                            <span className="sr-only">, call </span>
                            {when}
                          </span>
                        </span>
                      </span>
                      <span className="cw-cell bd-when">
                        <span className="sr-only">, call </span>
                        {when}
                      </span>
                      <span className="cw-status" data-tone={STATUS_TONE[status]}>
                        <span className="sr-only">, status </span>
                        {STATUS_LABEL[status]}
                      </span>
                      <span className="cw-cell cw-date lp-date">
                        <span className="sr-only">, booked </span>
                        {shortDate(b.$createdAt)}
                      </span>
                      <LuChevronRight className="cw-go" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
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

      <BookingDrawer
        booking={open}
        theme={theme}
        busy={busy}
        onClose={() => setOpenId(null)}
        onStatus={(b, s) => void setStatus(b, s)}
        onDelete={(b) => void remove(b)}
      />
    </div>
  );
};
