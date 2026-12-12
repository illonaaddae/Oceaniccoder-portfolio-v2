import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import type { Testimonial } from "@/types";

const createTestimonial = vi.fn();
const reset = vi.fn();
vi.mock("@/services/api/testimonials", () => ({
  createTestimonial: (...a: unknown[]) => createTestimonial(...a),
}));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ ref: vi.fn(), token: "tok", error: null, reset }),
}));

import { KindWordsPage, KindWordsSection } from "./KindWords";

const wrap = (ui: React.ReactNode) =>
  render(
    <HelmetProvider>
      <MemoryRouter>
        <div className="rd code">{ui}</div>
      </MemoryRouter>
    </HelmetProvider>,
  );

const note = (over: Partial<Testimonial> = {}): Testimonial => ({
  $id: "t1",
  name: "Ama Owusu",
  role: "Product manager",
  company: "Acme",
  content: "Clear, calm and quick to ship.",
  ...over,
});

beforeEach(() => {
  createTestimonial.mockReset();
  reset.mockReset();
});

describe("KindWordsSection", () => {
  it("shows nothing until there is an approved note", () => {
    const { container } = wrap(<KindWordsSection items={[]} />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("shows each quote with who said it, and the link to share one", () => {
    wrap(
      <KindWordsSection items={[note(), note({ $id: "t2", name: "Kofi", company: undefined })]} />,
    );
    expect(screen.getByRole("heading", { name: "Kind words" })).toBeInTheDocument();
    expect(screen.getByText("2 notes")).toBeInTheDocument();
    expect(screen.getAllByText("Clear, calm and quick to ship.")).toHaveLength(2);
    expect(screen.getByText("Product manager, Acme")).toBeInTheDocument();
    expect(screen.getByText("Product manager")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /share a few words/i })).toHaveAttribute(
      "href",
      "/new/code/kind-words",
    );
  });
});

describe("KindWordsSection, many notes", () => {
  it("shows three, then three more with each press", () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      note({ $id: `n${i}`, name: `Person ${i + 1}`, content: `Note number ${i + 1}.` }),
    );
    wrap(<KindWordsSection items={many} />);
    expect(screen.getAllByRole("figure")).toHaveLength(3);
    expect(screen.getByText("Showing 3 of 7")).toBeInTheDocument();
    userEvent.click(screen.getByRole("button", { name: "Show more kind words" }));
    expect(screen.getAllByRole("figure")).toHaveLength(6);
    expect(screen.getByText("Note number 4.").closest("figure")).toHaveFocus();
    userEvent.click(screen.getByRole("button", { name: "Show more kind words" }));
    expect(screen.getAllByRole("figure")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /show more/i })).toBeNull();
  });
});

describe("KindWordsPage", () => {
  it("says what is missing and moves to the first gap", async () => {
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />);
    await user.click(screen.getByRole("button", { name: /^send/i }));
    expect(screen.getByText("Please add your name.")).toBeInTheDocument();
    expect(screen.getByText("Please add your role.")).toBeInTheDocument();
    expect(screen.getByText("Please write a few words.")).toBeInTheDocument();
    expect(screen.getByText(/tick the box/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveFocus();
    expect(createTestimonial).not.toHaveBeenCalled();
  });

  it("won't send without the consent box", async () => {
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />);
    await user.type(screen.getByLabelText(/^name/i), "Ama Owusu");
    await user.type(screen.getByLabelText(/your role/i), "Product manager");
    await user.type(screen.getByLabelText(/your words/i), "Clear, calm and quick to ship.");
    await user.click(screen.getByRole("button", { name: /^send/i }));
    expect(screen.getByRole("checkbox")).toHaveFocus();
    expect(createTestimonial).not.toHaveBeenCalled();
  });

  it("sends the trimmed fields with the spam token, then thanks them", async () => {
    createTestimonial.mockResolvedValue({});
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />);
    await user.type(screen.getByLabelText(/^name/i), "  Ama Owusu ");
    await user.type(screen.getByLabelText(/your role/i), "Product manager");
    await user.type(screen.getByLabelText(/your words/i), "Clear, calm and quick to ship.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /^send/i }));
    await waitFor(() => expect(createTestimonial).toHaveBeenCalledTimes(1));
    expect(createTestimonial).toHaveBeenCalledWith(
      { name: "Ama Owusu", role: "Product manager", content: "Clear, calm and quick to ship." },
      "tok",
      undefined,
    );
    const thanks = await screen.findByRole("heading", { name: "Thank you, Ama." });
    expect(thanks).toHaveFocus();
  });

  it("keeps their words and explains when sending fails", async () => {
    createTestimonial.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />);
    await user.type(screen.getByLabelText(/^name/i), "Ama");
    await user.type(screen.getByLabelText(/your role/i), "Mentee");
    await user.type(screen.getByLabelText(/your words/i), "She explained things patiently.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /^send/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/connection dropped/i);
    expect(screen.getByLabelText(/your words/i)).toHaveValue("She explained things patiently.");
  });

  it("refuses a photo that isn't an image", async () => {
    const { container } = wrap(<KindWordsPage />);
    const file = new File(["x"], "notes.pdf", { type: "application/pdf" });
    userEvent.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      file,
      undefined,
      { applyAccept: false },
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/JPEG, PNG, GIF or WebP/);
  });
});
