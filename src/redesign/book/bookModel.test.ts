import { describe, expect, it } from "vitest";
import {
  bookingMailto,
  dateKey,
  isValidContact,
  problemFor,
  PROBLEMS,
  readableDate,
  shiftDate,
  slotUnavailable,
  TIME_SLOTS,
} from "./bookModel";

describe("booking page model", () => {
  it("formats local calendar days without UTC date drift", () => {
    expect(dateKey(new Date(2026, 11, 31))).toBe("2026-12-31");
    expect(dateKey(shiftDate(new Date(2026, 11, 31), 1))).toBe("2027-01-01");
  });

  it("accepts a name and valid email only", () => {
    expect(isValidContact("Ada Lovelace", "ada@example.com")).toBe(true);
    expect(isValidContact("  ", "ada@example.com")).toBe(false);
    expect(isValidContact("Ada", "ada@invalid")).toBe(false);
  });

  it("marks either calendar conflicts or saved bookings unavailable", () => {
    expect(slotUnavailable(TIME_SLOTS[0], { [TIME_SLOTS[0]]: false }, new Set())).toBe(true);
    expect(slotUnavailable(TIME_SLOTS[1], {}, new Set([TIME_SLOTS[1]]))).toBe(true);
    expect(slotUnavailable(TIME_SLOTS[2], { [TIME_SLOTS[2]]: true }, new Set())).toBe(false);
  });

  it("formats the chosen calendar date in the visitor timezone", () => {
    expect(readableDate("2026-12-11", "Africa/Accra")).toContain("December 11, 2026");
  });
});

describe("booking failures", () => {
  it("says the call is not booked and offers email when the server fails", () => {
    for (const status of [500, 502, 503, 404]) {
      expect(problemFor(status, {})).toBe(PROBLEMS.server);
    }
    expect(PROBLEMS.server.title).toBe("Your call isn’t booked yet.");
    expect(PROBLEMS.server.offerEmail).toBe(true);
    expect(problemFor(400, { error: "booking_failed" })).toBe(PROBLEMS.server);
  });

  it("asks the visitor to wait when rate limited", () => {
    expect(problemFor(429, { error: "Too many requests" })).toBe(PROBLEMS.busy);
  });

  it("turns a validation reason into a sentence", () => {
    const problem = problemFor(400, { error: "email is invalid" });
    expect(problem.detail).toBe("Email is invalid. Fix it above, then confirm again.");
    expect(problem.offerEmail).toBe(false);
  });

  it("builds an email with the chosen call in the subject", () => {
    const href = bookingMailto({
      topic: "Mentorship Session",
      date: "Saturday, December 19, 2026",
      time: "10:00 AM",
      zone: "Accra",
      name: "Ama",
    });
    expect(href.startsWith("mailto:hello@oceaniccoder.dev?subject=")).toBe(true);
    const subject = decodeURIComponent(href.split("subject=")[1].split("&")[0]);
    expect(subject).toBe(
      "Call request: Mentorship Session, Saturday, December 19, 2026 at 10:00 AM (Accra time)",
    );
    expect(decodeURIComponent(href.split("body=")[1])).toContain("Ama");
  });
});
