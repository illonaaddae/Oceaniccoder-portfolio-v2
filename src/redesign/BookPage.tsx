/* global HTMLHeadingElement */
import {
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import PageMeta from "./PageMeta";
import { PAGES } from "./seo";
import { PERSON } from "./data";
import {
  LuArrowLeft,
  LuArrowRight,
  LuCalendarDays,
  LuCheck,
  LuCircleAlert,
  LuGlobe,
  LuVideo,
} from "react-icons/lu";
import { useTurnstile } from "@/hooks/useTurnstile";
import TurnstileSlot from "../components/TurnstileSlot";
import { CustomSelect, type SelectGroup } from "@/components/ui";
import { RdModeContext } from "./shared";
import { getBookedTimesForDate } from "../services/api/bookings";
import { apiUrl } from "../utils/apiUrl";
import "./book.css";
import {
  bookingMailto,
  type BookingProblem,
  dateKey,
  isValidContact,
  MEETING_TYPES,
  problemFor,
  PROBLEMS,
  readableDate,
  shiftDate,
  slotUnavailable,
  TIME_SLOTS,
  TIMEZONE_GROUPS,
  timezoneLabel,
} from "./book/bookModel";

type BookingForm = {
  name: string;
  email: string;
  phone: string;
  meetingType: string;
  preferredDate: string;
  preferredTime: string;
  timezone: string;
  message: string;
  preferredPlatform: string;
};
type AvailabilityState = "idle" | "loading" | "checked" | "unverified" | "error";
type BookingResponse = {
  error?: string;
  message?: string;
  booking?: { $id?: string };
  meetLink?: string | null;
  zoomLink?: string | null;
  calendarEventLink?: string | null;
  _phase?: string;
};

const today = new Date();
const minDate = dateKey(shiftDate(today, 1));
const maxDate = dateKey(shiftDate(today, 89));
const initialTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
// Same platforms and wording as the live booking section.
const PLATFORMS = [
  {
    id: "google",
    label: "Google Meet",
    note: "Browser-based, no install needed.",
  },
  { id: "zoom", label: "Zoom", note: "Zoom client or browser link." },
];

/* Each zone reads as offset tag, city, then the time there now (after
   Riverside's and Linktree's pickers), so a visitor can check it at a glance. */
function withLocalTimes(groups: readonly SelectGroup[], now = new Date()): SelectGroup[] {
  return groups.map(({ group, options }) => ({
    group,
    options: options.map(({ value }) => {
      const [city, offset] = timezoneLabel(value, now).split(" · ");
      const time = new Intl.DateTimeFormat("en", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: value,
      }).format(now);
      return {
        value,
        label: city,
        icon: <span className="bk-tz-offset">{offset}</span>,
        meta: <span className="bk-tz-time">{time}</span>,
      };
    }),
  }));
}

const WIDE = "(min-width: 960px)";
function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/* The call as it will sit in her day: the date set large, then a strip of
   her calling hours (9 AM to 6 PM) with the booked slot drawn in. */
const DAY_START = 9 * 60;
const DAY_END = 18 * 60;
const STRIP_TICKS = ["9 AM", "12 PM", "3 PM", "6 PM"];

function minutesOf(slot: string): number {
  const match = slot.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return DAY_START;
  const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return hour * 60 + Number(match[2]);
}

function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

function CallPreview({
  topic,
  duration,
  date,
  time,
  timezone,
  zoneCity,
  zoneOffset,
  platform,
  onChangeDay,
  onChangeTime,
}: {
  topic: string;
  duration: string;
  date: string;
  time: string;
  timezone: string;
  zoneCity: string;
  zoneOffset: string;
  platform: string;
  onChangeDay: () => void;
  onChangeTime: () => void;
}) {
  const [year, month, day] = date.split("-").map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 12));
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en", { ...options, timeZone: timezone }).format(noon);
  const start = minutesOf(time);
  const length = Number.parseInt(duration, 10) || 30;
  const end = start + length;
  const span = DAY_END - DAY_START;
  const left = ((start - DAY_START) / span) * 100;
  const width = (length / span) * 100;

  return (
    <section className="bk-call" aria-label="Your call">
      <p className="bk-call-label">Your call</p>
      <div className="bk-call-date">
        <span className="bk-call-day" aria-hidden="true">
          {day}
        </span>
        <span className="bk-call-when">
          <span>{part({ month: "long" })}</span>
          <span>{part({ weekday: "long" })}</span>
        </span>
        <span className="sr-only">{readableDate(date, timezone)}</span>
      </div>
      <p className="bk-call-topic">{topic}</p>
      <p className="bk-call-meta">
        {duration} · {platform}
      </p>
      <figure className="bk-strip">
        <figcaption className="bk-strip-time">
          {clock(start)} – {clock(end)}
          <span>
            {zoneCity} · {zoneOffset}
          </span>
        </figcaption>
        <div className="bk-strip-track" aria-hidden="true">
          <span className="bk-strip-slot" style={{ left: `${left}%`, width: `${width}%` }} />
        </div>
        <div className="bk-strip-ticks" aria-hidden="true">
          {STRIP_TICKS.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
      </figure>
      <div className="bk-call-actions">
        <button type="button" onClick={onChangeDay}>
          Change day
        </button>
        <button type="button" onClick={onChangeTime}>
          Change time or topic
        </button>
      </div>
    </section>
  );
}

export default function BookPage({ niche = "code" }: { niche?: string }) {
  const id = useId();
  const theme = useContext(RdModeContext);
  const timezoneLabelId = `${id}-timezone-label`;
  const [form, setForm] = useState<BookingForm>({
    name: "",
    email: "",
    phone: "",
    meetingType: "",
    preferredDate: "",
    preferredTime: "",
    timezone: initialTimezone,
    message: "",
    preferredPlatform: "google",
  });
  const [step, setStep] = useState(0);
  const wide = useWide();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const [booked, setBooked] = useState<ReadonlySet<string>>(new Set());
  const [availabilityState, setAvailabilityState] = useState<AvailabilityState>("idle");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState<BookingProblem | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string }>({});
  const [sent, setSent] = useState<BookingResponse | null>(null);
  const [bookingRef, setBookingRef] = useState("");
  const turnstile = useTurnstile();
  const heading = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const selectedType = MEETING_TYPES.find((type) => type.id === form.meetingType);
  const [zoneCity, zoneOffset] = timezoneLabel(form.timezone).split(" · ");
  const zoneGroups = useMemo(() => withLocalTimes(TIMEZONE_GROUPS), []);

  useEffect(() => {
    if (!form.preferredDate) return;
    const controller = new AbortController();
    let current = true;
    setAvailabilityState("loading");
    setAvailability({});
    setBooked(new Set());
    Promise.all([
      fetch(
        apiUrl(
          `/api/get-availability?date=${form.preferredDate}&timezone=${encodeURIComponent(form.timezone)}`,
        ),
        { signal: controller.signal },
      ).then(async (response) => {
        if (!response.ok) throw new Error("availability");
        return (await response.json()) as {
          available?: Record<string, boolean>;
          unverified?: boolean;
        };
      }),
      getBookedTimesForDate(form.preferredDate),
    ])
      .then(([calendar, existing]) => {
        if (!current) return;
        setAvailability(calendar.available ?? {});
        setBooked(existing);
        setAvailabilityState(calendar.unverified ? "unverified" : "checked");
      })
      .catch(() => {
        if (current) setAvailabilityState("error");
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [form.preferredDate, form.timezone]);

  // A new step or the sent screen takes focus to the heading. Not on first
  // load: there the first Tab should reach the skip link and the header.
  // Compared with what was shown, since Strict Mode runs effects twice.
  const shown = useRef({ step, sent });
  useEffect(() => {
    if (shown.current.step === step && shown.current.sent === sent) return;
    shown.current = { step, sent };
    heading.current?.focus({ preventScroll: true });
  }, [step, sent]);

  function change<K extends keyof BookingForm>(key: K, value: BookingForm[K]) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
      ...(key === "preferredDate" ? { preferredTime: "" } : {}),
    }));
    setError("");
  }

  function selectDate(date: string) {
    if (date < minDate || date > maxDate) return;
    change("preferredDate", date);
    if (!wide) setStep(1);
  }

  function selectSlot(time: string) {
    change("preferredTime", time);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const nextFieldErrors: { name?: string; email?: string } = {};
    if (!form.name.trim()) nextFieldErrors.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextFieldErrors.email = "Enter a valid email address.";
    }
    setFieldErrors(nextFieldErrors);
    // The first field to fix takes focus, so its error is read with it.
    if (nextFieldErrors.name) nameRef.current?.focus();
    else if (nextFieldErrors.email) emailRef.current?.focus();
    if (Object.keys(nextFieldErrors).length) return;
    if (!isValidContact(form.name, form.email)) {
      return;
    }
    if (!turnstile.token) {
      setError("Please wait for the spam check to finish, then try again.");
      return;
    }
    setError("");
    setProblem(null);
    setSaving(true);
    try {
      const response = await fetch(apiUrl("/api/create-booking"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, turnstileToken: turnstile.token }),
        signal: AbortSignal.timeout(30000),
      });
      const data = (await response.json().catch(() => ({}))) as BookingResponse;
      if (response.status === 409) {
        setError(data.message || "That time was just taken. Choose another time.");
        setStep(1);
        return;
      }
      if (!response.ok) {
        setProblem(problemFor(response.status, data));
        return;
      }
      setBookingRef(
        data.booking?.$id?.slice(-8).toUpperCase() || "OC" + Date.now().toString().slice(-6),
      );
      setSent(data);
    } catch (caught) {
      setProblem(
        caught instanceof Error && caught.name === "TimeoutError" ? PROBLEMS.slow : PROBLEMS.server,
      );
    } finally {
      setSaving(false);
      turnstile.reset();
    }
  }

  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
  const calendarStart = shiftDate(monthStart, -monthStart.getDay());
  const calendarDays = Array.from({ length: 42 }, (_, index) => shiftDate(calendarStart, index));
  // One Tab stop for the days: the chosen day, else the last one focused, else
  // the first open day this month. Arrow keys move between open days.
  const dayKeys = calendarDays.map(dateKey);
  const openKeys = dayKeys.filter((key) => key >= minDate && key <= maxDate);
  const tabDay =
    [form.preferredDate, focusedDay].find((key) => key && openKeys.includes(key)) ??
    openKeys.find((key) => Number(key.slice(5, 7)) === month.getMonth() + 1) ??
    openKeys[0];

  function moveDay(event: KeyboardEvent<HTMLDivElement>) {
    const from = (event.target as HTMLElement).dataset.day;
    if (!from) return;
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let to: string | undefined;
    if (event.key === "Home") to = openKeys[0];
    else if (event.key === "End") to = openKeys[openKeys.length - 1];
    else if (steps[event.key]) {
      const step = steps[event.key];
      for (let i = dayKeys.indexOf(from) + step; i >= 0 && i < dayKeys.length; i += step) {
        if (openKeys.includes(dayKeys[i])) {
          to = dayKeys[i];
          break;
        }
      }
    } else return;
    event.preventDefault();
    if (!to) return;
    setFocusedDay(to);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-day="${to}"]`)?.focus();
  }
  const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
    month,
  );

  if (sent) {
    return (
      <section className="wrap bk-page" data-niche={niche} aria-labelledby={`${id}-title`}>
        <PageMeta {...PAGES.book} title={`Call booked · ${PERSON.name}`} />
        <div className="bk-stage bk-success">
          <p className="bk-kicker">
            <LuCheck aria-hidden="true" /> Booking received · {bookingRef}
          </p>
          <h1 id={`${id}-title`} ref={heading} tabIndex={-1} className="bk-title">
            You&rsquo;re on the calendar.
          </h1>
          <p className="bk-intro">
            Your {selectedType?.label ?? "call"} is set for {form.preferredTime} on{" "}
            {readableDate(form.preferredDate, form.timezone)} ({form.timezone}).
          </p>
          <p className="bk-next">
            {sent.meetLink || sent.zoomLink
              ? "The meeting link is ready below."
              : sent.calendarEventLink
                ? "The calendar event is ready below."
                : "Your booking was saved, but a meeting link was not returned. Please contact me to arrange the call details."}
          </p>
          <div className="bk-success-links">
            {sent.meetLink && (
              <a
                className="rd-btn rd-btn-primary"
                href={sent.meetLink}
                target="_blank"
                rel="noreferrer"
              >
                Open meeting link
              </a>
            )}
            {sent.zoomLink && (
              <a
                className="rd-btn rd-btn-primary"
                href={sent.zoomLink}
                target="_blank"
                rel="noreferrer"
              >
                Open Zoom meeting
              </a>
            )}
            {sent.calendarEventLink && (
              <a
                className="bk-text-link"
                href={sent.calendarEventLink}
                target="_blank"
                rel="noreferrer"
              >
                View calendar event
              </a>
            )}
          </div>
        </div>
      </section>
    );
  }

  const dayPicker = (
    <>
      <fieldset className="bk-calendar">
        <legend className="sr-only">Choose a day. The arrow keys move between days.</legend>
        <div className="bk-month">
          <button
            type="button"
            className="rd-btn rd-btn-secondary"
            aria-label="Previous month"
            disabled={dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 0)) < minDate}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            ‹
          </button>
          <strong>{monthLabel}</strong>
          <button
            type="button"
            className="rd-btn rd-btn-secondary"
            aria-label="Next month"
            disabled={dateKey(new Date(month.getFullYear(), month.getMonth() + 1, 1)) > maxDate}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            ›
          </button>
        </div>
        <div className="bk-calendar-grid" aria-hidden="true">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {/* Arrow keys move focus between the day buttons inside. */}
        <div className="bk-calendar-grid" onKeyDown={moveDay}>
          {calendarDays.map((date) => {
            const key = dateKey(date);
            const outside = date.getMonth() !== month.getMonth();
            const disabled = key < minDate || key > maxDate;
            return (
              <button
                type="button"
                key={key}
                className={`rd-btn ${form.preferredDate === key ? "rd-btn-primary" : "rd-btn-secondary"} bk-day`}
                disabled={disabled}
                tabIndex={key === tabDay ? 0 : -1}
                data-day={key}
                onFocus={() => setFocusedDay(key)}
                aria-label={new Intl.DateTimeFormat("en", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                }).format(date)}
                aria-pressed={form.preferredDate === key}
                data-outside={outside || undefined}
                onClick={() => selectDate(key)}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="bk-timezone">
        <div id={timezoneLabelId} className="bk-timezone-label">
          <LuGlobe aria-hidden="true" /> Your timezone
        </div>
        <CustomSelect
          value={form.timezone}
          onChange={(zone) => change("timezone", zone)}
          groups={zoneGroups}
          theme={theme}
          searchable
          labelId={timezoneLabelId}
          className="bk-zone-select"
        />
      </div>
    </>
  );

  const timePicker = (
    <>
      <fieldset className="bk-types">
        <legend>What would you like to discuss?</legend>
        {MEETING_TYPES.map((type) => (
          <button
            type="button"
            key={type.id}
            className={`rd-btn ${form.meetingType === type.id ? "rd-btn-primary" : "rd-btn-secondary"} bk-choice`}
            aria-pressed={form.meetingType === type.id}
            onClick={() => change("meetingType", type.id)}
          >
            <strong>{type.label}</strong>
            <span>{type.duration}</span>
          </button>
        ))}
      </fieldset>
      <div className="bk-slot-heading">
        <h3>Available times</h3>
        <span aria-live="polite">{availabilityState === "loading" ? "Checking times…" : ""}</span>
      </div>
      {availabilityState === "loading" ? (
        <div className="bk-slots bk-slots-skeleton" aria-label="Loading available times">
          {TIME_SLOTS.slice(0, 6).map((slot) => (
            <span key={slot} />
          ))}
        </div>
      ) : (
        <div className="bk-slots">
          {TIME_SLOTS.map((slot) => {
            const unavailable = slotUnavailable(slot, availability, booked);
            return (
              <button
                type="button"
                key={slot}
                className={`rd-btn ${form.preferredTime === slot ? "rd-btn-primary" : "rd-btn-secondary"} bk-slot`}
                disabled={unavailable}
                aria-pressed={form.preferredTime === slot}
                onClick={() => !unavailable && selectSlot(slot)}
              >
                <span>{slot}</span>
                {unavailable && <small>Unavailable</small>}
              </button>
            );
          })}
        </div>
      )}
      {availabilityState === "checked" &&
        TIME_SLOTS.every((slot) => slotUnavailable(slot, availability, booked)) && (
          <p className="bk-note">No times are available on this day. Choose another date.</p>
        )}
      {availabilityState === "unverified" && (
        <p className="bk-note" role="status">
          Calendar availability could not be verified. The server will check your choice again when
          you confirm.
        </p>
      )}
      {availabilityState === "error" && (
        <p className="bk-note" role="status">
          Availability could not be loaded. The server will recheck your selected time before
          saving.
        </p>
      )}
      {form.preferredTime && (
        <button
          type="button"
          className="rd-btn rd-btn-primary bk-continue"
          disabled={!form.meetingType}
          onClick={() => setStep(2)}
        >
          Continue with {form.preferredTime}
          <LuArrowRight aria-hidden="true" />
        </button>
      )}
      {form.preferredTime && !form.meetingType && (
        <p className="bk-note">Choose what you&rsquo;d like to discuss to continue.</p>
      )}
    </>
  );

  // Wide screens show the day and the time side by side as one step.
  const steps = wide
    ? [
        { label: "Day and time", to: 0 },
        { label: "Details", to: 2 },
      ]
    : [
        { label: "Day", to: 0 },
        { label: "Time", to: 1 },
        { label: "Details", to: 2 },
      ];
  const current = wide ? (step === 2 ? 1 : 0) : step;

  return (
    <section className="wrap bk-page" data-niche={niche} aria-labelledby={`${id}-title`}>
      <PageMeta {...PAGES.book} />
      <div className="bk-stage">
        <header className="bk-heading">
          <p className="bk-kicker">
            <LuCalendarDays aria-hidden="true" /> A little time to talk
          </p>
          <h1 id={`${id}-title`} ref={heading} tabIndex={-1} className="bk-title">
            Book a call.
          </h1>
          <p className="bk-intro">
            Choose a time that works for you. The available times are shown in your timezone.
          </p>
        </header>

        <div
          className="bk-progress"
          role="group"
          aria-label={`Step ${current + 1} of ${steps.length}`}
        >
          {steps.map(({ label, to }, index) => (
            <button
              type="button"
              key={label}
              className="bk-progress-step"
              aria-current={current === index ? "step" : undefined}
              onClick={() => index < current && setStep(to)}
              disabled={index > current}
            >
              <span>{index < current ? <LuCheck aria-hidden="true" /> : index + 1}</span>
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} noValidate>
          {step < 2 && wide && (
            <div className="bk-step bk-pick">
              <div className="bk-pick-day">
                <h2 className="bk-question">Which day suits you?</h2>
                <p className="bk-hint">
                  Calls are available from tomorrow through the next 90 days.
                </p>
                {dayPicker}
              </div>
              <div className="bk-pick-time">
                <h2 className="bk-question">Choose a time.</h2>
                {form.preferredDate ? (
                  <>
                    <p className="bk-hint">
                      {readableDate(form.preferredDate, form.timezone)} · {zoneCity}
                    </p>
                    {timePicker}
                  </>
                ) : (
                  <p className="bk-hint">Pick a day and its open times appear here.</p>
                )}
              </div>
            </div>
          )}

          {step === 0 && !wide && (
            <div className="bk-step">
              <h2 className="bk-question">Which day suits you?</h2>
              <p className="bk-hint">Calls are available from tomorrow through the next 90 days.</p>
              {dayPicker}
            </div>
          )}

          {step === 1 && !wide && (
            <div className="bk-step">
              <button type="button" className="bk-back" onClick={() => setStep(0)}>
                <LuArrowLeft aria-hidden="true" /> Change day
              </button>
              <h2 className="bk-question">Choose a time.</h2>
              <p className="bk-hint">
                {readableDate(form.preferredDate, form.timezone)} · {zoneCity}
              </p>
              {timePicker}
            </div>
          )}

          {step === 2 && (
            <div className="bk-step bk-details">
              <CallPreview
                topic={selectedType?.label ?? "Call"}
                duration={selectedType?.duration ?? ""}
                date={form.preferredDate}
                time={form.preferredTime}
                timezone={form.timezone}
                zoneCity={zoneCity}
                zoneOffset={zoneOffset}
                platform={
                  PLATFORMS.find((platform) => platform.id === form.preferredPlatform)?.label ?? ""
                }
                onChangeDay={() => setStep(0)}
                onChangeTime={() => setStep(1)}
              />
              <div className="bk-details-form">
                <h2 className="bk-question">A few details.</h2>
                <p className="bk-hint">Where should the call invitation go?</p>
                <div className="bk-fields">
                  {/* Each error sits under its field, outside the label, so the
                      field's name stays its label alone; aria-describedby
                      reads the error with it. */}
                  <div className="bk-field">
                    <label htmlFor={`${id}-name`} className="bk-label-row">
                      <span>Name</span>
                    </label>
                    <input
                      ref={nameRef}
                      id={`${id}-name`}
                      className="hl-input"
                      autoComplete="name"
                      required
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? `${id}-name-error` : undefined}
                      value={form.name}
                      onChange={(event) => {
                        change("name", event.target.value);
                        setFieldErrors((previous) => ({ ...previous, name: undefined }));
                      }}
                    />
                    {fieldErrors.name && (
                      <span id={`${id}-name-error`} className="bk-field-error">
                        {fieldErrors.name}
                      </span>
                    )}
                  </div>
                  <div className="bk-field">
                    <label htmlFor={`${id}-email`} className="bk-label-row">
                      <span>Email</span>
                    </label>
                    <input
                      ref={emailRef}
                      id={`${id}-email`}
                      className="hl-input"
                      type="email"
                      autoComplete="email"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? `${id}-email-error` : undefined}
                      value={form.email}
                      onChange={(event) => {
                        change("email", event.target.value);
                        setFieldErrors((previous) => ({ ...previous, email: undefined }));
                      }}
                    />
                    {fieldErrors.email && (
                      <span id={`${id}-email-error`} className="bk-field-error">
                        {fieldErrors.email}
                      </span>
                    )}
                  </div>
                  <div className="bk-field">
                    <label htmlFor={`${id}-phone`} className="bk-label-row">
                      <span>
                        Phone<span className="sr-only">,</span>
                      </span>{" "}
                      <span className="bk-optional">Optional</span>
                    </label>
                    <input
                      id={`${id}-phone`}
                      className="hl-input"
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(event) => change("phone", event.target.value)}
                    />
                  </div>
                  <fieldset className="bk-platforms">
                    <legend>Meeting platform</legend>
                    <div className="bk-platform-options">
                      {PLATFORMS.map((platform) => {
                        const selected = form.preferredPlatform === platform.id;
                        return (
                          <label
                            key={platform.id}
                            className={`rd-btn ${selected ? "rd-btn-primary" : "rd-btn-secondary"} bk-platform`}
                          >
                            <input
                              type="radio"
                              name={`${id}-platform`}
                              value={platform.id}
                              checked={selected}
                              aria-describedby={selected ? `${id}-platform-note` : undefined}
                              onChange={() => change("preferredPlatform", platform.id)}
                            />
                            <LuVideo aria-hidden="true" />
                            {platform.label}
                          </label>
                        );
                      })}
                    </div>
                    <p id={`${id}-platform-note`} className="bk-platform-note">
                      {PLATFORMS.find((platform) => platform.id === form.preferredPlatform)?.note}
                    </p>
                  </fieldset>
                  <div className="bk-field">
                    <label htmlFor={`${id}-message`} className="bk-label-row">
                      <span>Anything you&rsquo;d like to add?</span>{" "}
                      <span className="bk-optional">Optional</span>
                    </label>
                    <textarea
                      id={`${id}-message`}
                      className="hl-input"
                      rows={4}
                      value={form.message}
                      onChange={(event) => change("message", event.target.value)}
                    />
                  </div>
                </div>
                <TurnstileSlot turnstile={turnstile} />
                <p className="bk-status" role="status" aria-live="polite">
                  {turnstile.error
                    ? "Spam check unavailable. Reload and try again."
                    : turnstile.token
                      ? "Spam check complete."
                      : "Running a quick spam check. Confirmation unlocks when it is ready."}
                </p>
                {error && (
                  <p className="bk-error" role="alert">
                    {error}
                  </p>
                )}
                {problem && (
                  <div className="bk-problem" role="alert">
                    <LuCircleAlert className="bk-problem-icon" aria-hidden="true" />
                    <div>
                      <p className="bk-problem-title">{problem.title}</p>
                      <p className="bk-problem-text">{problem.detail}</p>
                      {problem.offerEmail && (
                        <a
                          className="bk-problem-link"
                          href={bookingMailto({
                            topic: selectedType?.label ?? "A call",
                            date: readableDate(form.preferredDate, form.timezone),
                            time: form.preferredTime,
                            zone: zoneCity,
                            name: form.name.trim(),
                          })}
                        >
                          Email me the time instead
                        </a>
                      )}
                    </div>
                  </div>
                )}
                {/* aria-disabled, not disabled: pressed, it keeps focus while
                    it saves. submit() turns the extra presses away. */}
                <button
                  className="rd-btn rd-btn-primary bk-confirm"
                  type="submit"
                  aria-disabled={saving || !turnstile.token || undefined}
                  aria-busy={saving || undefined}
                >
                  {saving ? "Saving your booking…" : "Confirm booking"}
                  <LuArrowRight aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </form>
        {error && step !== 2 && (
          <p className="bk-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
