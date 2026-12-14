import React from "react";
import {
  LuCalendar,
  LuCalendarCheck,
  LuCalendarX,
  LuCheck,
  LuClock,
  LuExternalLink,
  LuGlobe,
  LuMail,
  LuMessageSquareText,
  LuPhone,
  LuTrash2,
  LuVideo,
  LuX,
} from "react-icons/lu";
import type { Booking } from "@/services/api/bookings";
import { DetailDrawer, DrawerSection } from "../../shell/DetailDrawer";
import { Facts, dateTime, initials, type Fact } from "../shared/listKit";
import {
  STATUS_LABEL,
  STATUS_TONE,
  callDay,
  meetingOf,
  statusOf,
  type BookingStatus,
} from "./bookingView";

type Props = {
  booking: Booking | null;
  theme: "light" | "dark";
  busy: boolean;
  onClose: () => void;
  onStatus: (b: Booking, status: Exclude<BookingStatus, "pending">) => void;
  onDelete: (b: Booking) => void;
};

/** One booking: when the call is, who it's with, and accept, decline or delete. */
export function BookingDrawer({ booking: b, theme, busy, onClose, onStatus, onDelete }: Props) {
  const status = b ? statusOf(b) : "pending";
  const meeting = b ? meetingOf(b) : { label: "" };
  const link = b?.meetingLink || b?.zoomLink;

  const facts: Fact[] = b
    ? [
        {
          icon: LuCalendar,
          label: "Call",
          value: `${callDay(b.preferredDate)}, ${b.preferredTime || "time not set"}`,
        },
        {
          icon: LuCalendarCheck,
          label: "Status",
          value: (
            <span className="cw-status" data-tone={STATUS_TONE[status]}>
              {STATUS_LABEL[status]}
            </span>
          ),
        },
        { icon: LuGlobe, label: "Their time zone", value: b.timezone || "Not given" },
        { icon: LuClock, label: "Booked", value: dateTime(b.$createdAt) || "Unknown" },
        {
          icon: LuMail,
          label: "Email",
          value: (
            <a className="lp-mail" href={`mailto:${b.email}`}>
              {b.email}
            </a>
          ),
        },
        {
          icon: LuPhone,
          label: "Phone",
          value: b.phone ? (
            <a className="lp-mail" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>
              {b.phone}
            </a>
          ) : (
            "Not given"
          ),
        },
      ]
    : [];

  // Buttons stay focusable while a change is saving; they just do nothing.
  const act = (fn: () => void) => () => {
    if (!busy) fn();
  };

  return (
    <DetailDrawer
      open={!!b}
      onClose={onClose}
      theme={theme}
      lead={
        b && (
          <span className="cw-avatar cw-avatar-lg" aria-hidden="true">
            {initials(b.name)}
          </span>
        )
      }
      title={b?.name}
      subtitle={b && [meeting.label, meeting.duration].filter(Boolean).join(", ")}
      footer={
        b && (
          <>
            {status === "pending" && (
              <>
                <button
                  type="button"
                  className="rd-btn rd-btn-primary cw-btn"
                  aria-disabled={busy || undefined}
                  onClick={act(() => onStatus(b, "confirmed"))}
                >
                  <LuCheck aria-hidden="true" /> Accept
                </button>
                <button
                  type="button"
                  className="rd-btn rd-btn-secondary cw-btn"
                  aria-disabled={busy || undefined}
                  onClick={act(() => onStatus(b, "cancelled"))}
                >
                  <LuX aria-hidden="true" /> Decline
                </button>
              </>
            )}
            {status === "confirmed" && (
              <button
                type="button"
                className="rd-btn rd-btn-secondary cw-btn"
                aria-disabled={busy || undefined}
                onClick={act(() => onStatus(b, "cancelled"))}
              >
                <LuCalendarX aria-hidden="true" /> Cancel booking
              </button>
            )}
            <a className="rd-btn rd-btn-secondary cw-btn" href={`mailto:${b.email}`}>
              <LuMail aria-hidden="true" /> Email
            </a>
            <button
              type="button"
              className="cw-delete lp-end"
              aria-disabled={busy || undefined}
              onClick={act(() => onDelete(b))}
            >
              <LuTrash2 aria-hidden="true" /> Delete booking
            </button>
          </>
        )
      }
    >
      {b && (
        <>
          <div className="bd-facts">
            <Facts label="About this booking" facts={facts} />
          </div>

          {(link || b.calendarEventLink) && (
            <div className="bd-links">
              {link && (
                <a
                  className="rd-btn rd-btn-secondary cw-btn"
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <LuVideo aria-hidden="true" /> Join the call
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
              {b.calendarEventLink && (
                <a
                  className="rd-btn rd-btn-secondary cw-btn"
                  href={b.calendarEventLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <LuExternalLink aria-hidden="true" /> Calendar event
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          )}

          <DrawerSection icon={LuMessageSquareText} title="What they wrote">
            <p className="lp-letter">{b.message || "No message."}</p>
          </DrawerSection>

          <p className="lp-hint">
            Accepting, declining or cancelling changes the status here only. It doesn&rsquo;t email
            them or change the calendar event.
          </p>
        </>
      )}
    </DetailDrawer>
  );
}
