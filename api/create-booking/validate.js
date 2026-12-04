/* global require, module */
// What a visitor may send to /api/create-booking. The fields go into a
// calendar invite and a confirmation email sent to `email`, so each one is
// held to what the booking form can actually produce. No Cosmos or network
// calls here.

const { Invalid, validateSubmission } = require("../shared/submissions");
const { TIME_SLOTS, canonicalTime, isBookableDate } = require("../shared/bookingSlots");

const MEETING_TYPES = ["discovery", "project", "mentorship", "general"];
const PLATFORMS = ["google", "zoom"];
const DAY_MS = 24 * 60 * 60 * 1000;

// One plain ASCII address: no display name, no list, no quoted local part.
const EMAIL =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
// The name is the invite title and the email greeting, so it can't carry a
// link or an address.
const LINK_LIKE = /\/\/|www\.|@|\.(?:com|net|org|io|dev|xyz|info|biz|app|link|ly|co|me|ru|top)\b/i;
// Set by this function after the invite exists, never by the browser.
const SERVER_FIELDS = ["meetingLink", "zoomLink", "calendarEventLink"];

function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the booking row to store, or throws Invalid with a message safe to
 * show the visitor. The time and date rules are the ones /api/submit uses
 * (api/shared/bookingSlots.js): an offered time in any spelling, stored as the
 * offered label, on a day inside the booking window. The window starts a day
 * early (yesterday in UTC) so a visitor behind UTC can book their own today,
 * which the form's minimum date allows.
 */
function validateBooking(body, nowMs = Date.now()) {
  if (body && typeof body === "object") {
    for (const name of SERVER_FIELDS) {
      if (Object.hasOwn(body, name)) throw new Invalid(`Unexpected field: ${name}`);
    }
  }
  const doc = validateSubmission("bookings", body);

  if (!EMAIL.test(doc.email)) throw new Invalid("email is invalid");
  if (LINK_LIKE.test(doc.name)) throw new Invalid("name can't contain a link or an email address");
  if (!MEETING_TYPES.includes(doc.meetingType)) throw new Invalid("meetingType is invalid");
  const time = canonicalTime(doc.preferredTime);
  if (!time) throw new Invalid("preferredTime is invalid");
  doc.preferredTime = time;
  if (!isTimeZone(doc.timezone)) throw new Invalid("timezone is invalid");
  const platform = (doc.preferredPlatform || "google").toLowerCase();
  if (!PLATFORMS.includes(platform)) throw new Invalid("preferredPlatform is invalid");
  doc.preferredPlatform = platform;

  if (
    !isBookableDate(doc.preferredDate, nowMs) &&
    !isBookableDate(doc.preferredDate, nowMs - DAY_MS)
  ) {
    throw new Invalid("preferredDate is invalid or out of range");
  }
  return doc;
}

module.exports = { validateBooking, Invalid, TIME_SLOTS, MEETING_TYPES };
