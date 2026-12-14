import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Testimonial } from "@/types";

const kofi = {
  $id: "t1",
  name: "Kofi Boateng",
  role: "Mentee",
  content: "Her code reviews made me a better engineer.",
  rating: 4,
  approved: false,
  $createdAt: "2026-12-12T00:00:00.000Z",
} as Testimonial;

vi.mock("@/services/api", () => ({
  getMessages: vi.fn(async () => []),
  getSkills: vi.fn(async () => []),
  getProjects: vi.fn(async () => []),
  getCertifications: vi.fn(async () => []),
  getGallery: vi.fn(async () => []),
  getEducation: vi.fn(async () => []),
  getJourney: vi.fn(async () => []),
  getAbout: vi.fn(async () => null),
  getBlogPosts: vi.fn(async () => []),
  getTestimonials: vi.fn(async () => [kofi]),
  getSiteViews: vi.fn(async () => 0),
  getStorageStats: vi.fn(() => new Promise(() => {})),
}));

vi.mock("@/services/api/bookings", () => ({ getBookings: vi.fn(async () => []) }));
vi.mock("@/services/api/testimonialRequests", () => ({
  getTestimonialRequests: vi.fn(async () => ({ requests: [], sending: true })),
  sendTestimonialRequest: vi.fn(),
}));

import { AdminDashboard } from "./index";

const renderTestimonials = () =>
  render(
    <MemoryRouter initialEntries={["/admin/dashboard?tab=testimonials"]}>
      <AdminDashboard onLogout={() => {}} />
    </MemoryRouter>,
  );

// Regression: opening a testimonial used to call "open edit" and then "open new",
// and "open new" cleared the testimonial, so every edit started from a blank form.
describe("AdminDashboard testimonials", () => {
  it("opens a testimonial's own words when its row is clicked", async () => {
    renderTestimonials();
    fireEvent.click(await screen.findByRole("button", { name: /Kofi Boateng/ }));

    const drawer = await screen.findByRole("dialog", { name: "Edit testimonial" });
    expect(within(drawer).getByLabelText("Name")).toHaveValue("Kofi Boateng");
    expect(within(drawer).getByLabelText("Testimonial")).toHaveValue(kofi.content);
    expect(within(drawer).getByRole("button", { name: "Approve and publish" })).toBeInTheDocument();
  });

  it("opens a blank form for a new testimonial", async () => {
    renderTestimonials();
    await screen.findByRole("button", { name: /Kofi Boateng/ });
    fireEvent.click(screen.getByRole("button", { name: "New testimonial" }));

    const drawer = await screen.findByRole("dialog", { name: "New testimonial" });
    expect(within(drawer).getByLabelText("Name")).toHaveValue("");
  });
});
