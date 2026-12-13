import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Booking } from "@/services/api/bookings";
import { callDay, minutesOf, nextCall, todayKey } from "./Bookings/bookingView";

const api = vi.hoisted(() => ({
  getBookings: vi.fn(),
  updateBookingStatus: vi.fn(),
  deleteBooking: vi.fn(),
}));
vi.mock("@/services/api/bookings", () => api);

const { BookingsTab } = await import("./BookingsTab");

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return todayKey(d);
};

const booking = (over: Partial<Booking>): Booking => ({
  $id: "b1",
  name: "Ama Mensah",
  email: "ama@example.com",
  phone: "+233 20 000 0000",
  meetingType: "discovery",
  preferredDate: day(3),
  preferredTime: "10:00 AM",
  timezone: "Africa/Accra",
  message: "I need a site.",
  status: "pending",
  $createdAt: new Date().toISOString(),
  ...over,
});

const BOOKINGS = [
  booking({ $id: "b1" }),
  booking({ $id: "b2", name: "Kofi Boateng", status: "confirmed", meetingType: "mentorship" }),
  booking({ $id: "b3", name: "Efua Owusu", status: "cancelled", preferredDate: day(-5) }),
];

const rowNames = () =>
  within(screen.getByRole("list", { name: "Bookings" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);

beforeEach(() => {
  api.getBookings.mockReset().mockResolvedValue(BOOKINGS);
  api.updateBookingStatus.mockReset().mockResolvedValue(undefined);
  api.deleteBooking.mockReset().mockResolvedValue(undefined);
});

describe("BookingsTab", () => {
  it("says how many wait for an answer and names the call types as the site does", async () => {
    render(<BookingsTab theme="light" />);
    expect(await screen.findByText("1 waiting for an answer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ama Mensah/ })).toHaveTextContent("First call");
  });

  it("filters upcoming calls and searches", async () => {
    render(<BookingsTab theme="light" />);
    await screen.findByText("1 waiting for an answer");
    await userEvent.click(screen.getByRole("button", { name: /^Upcoming/ }));
    expect(rowNames()).toEqual(["Ama Mensah", "Kofi Boateng"]);
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search bookings" }), "mentor");
    expect(rowNames()).toEqual(["Kofi Boateng"]);
  });

  it("accepts a pending booking from its drawer", async () => {
    render(<BookingsTab theme="light" />);
    await userEvent.click(await screen.findByRole("button", { name: /^Ama Mensah/ }));
    const drawer = screen.getByRole("dialog", { name: "Ama Mensah" });
    expect(within(drawer).getByText("I need a site.")).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole("button", { name: "Accept" }));
    expect(api.updateBookingStatus).toHaveBeenCalledWith("b1", "confirmed");
    await waitFor(() =>
      expect(within(drawer).getByRole("button", { name: "Cancel booking" })).toBeInTheDocument(),
    );
  });

  it("deletes after asking and closes the drawer", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<BookingsTab theme="light" />);
    await userEvent.click(await screen.findByRole("button", { name: /^Efua Owusu/ }));
    await userEvent.click(screen.getByRole("button", { name: "Delete booking" }));
    expect(api.deleteBooking).toHaveBeenCalledWith("b3");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rowNames()).toEqual(["Ama Mensah", "Kofi Boateng"]);
  });

  it("says so when bookings can't load", async () => {
    api.getBookings.mockRejectedValue(new Error("down"));
    render(<BookingsTab theme="light" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load bookings");
  });
});

describe("bookingView", () => {
  it("reads 12-hour times", () => {
    expect(minutesOf("09:30 AM")).toBe(570);
    expect(minutesOf("12:00 PM")).toBe(720);
    expect(minutesOf("12:15 AM")).toBe(15);
    expect(minutesOf("02:00 PM")).toBe(840);
    expect(minutesOf("later")).toBeNaN();
  });

  it("shows the call day as given, whatever the time zone", () => {
    expect(callDay("2026-12-15", new Date("2026-06-01"))).toBe("Tue 15 Dec");
    expect(callDay("2027-01-04", new Date("2026-06-01"))).toBe("Mon 4 Jan 2027");
  });

  it("picks the soonest confirmed call still to come", () => {
    const list = [
      booking({ $id: "x", status: "confirmed", preferredDate: day(5) }),
      booking({ $id: "y", status: "confirmed", preferredDate: day(2), preferredTime: "02:00 PM" }),
      booking({ $id: "z", status: "confirmed", preferredDate: day(2), preferredTime: "09:00 AM" }),
      booking({ $id: "w", status: "confirmed", preferredDate: day(-1) }),
    ];
    expect(nextCall(list)?.$id).toBe("z");
  });
});
