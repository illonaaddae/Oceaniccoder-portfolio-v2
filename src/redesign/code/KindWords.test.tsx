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

const wrap = (ui: React.ReactNode, url = "/kind-words") =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[url]}>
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
      "/kind-words",
    );
  });
});

describe("KindWordsSection, many notes", () => {
  const many = Array.from({ length: 7 }, (_, i) =>
    note({ $id: `n${i}`, name: `Person ${i + 1}`, content: `Note number ${i + 1}.` }),
  );

  it("shows three a page and moves between pages", () => {
    wrap(<KindWordsSection items={many} />);
    const pager = screen.getByRole("navigation", { name: "Kind words pages" });
    expect(screen.getAllByRole("figure")).toHaveLength(3);
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();
    expect(pager).toBeInTheDocument();

    userEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getAllByRole("figure")).toHaveLength(3);
    expect(screen.queryByText("Note number 1.")).toBeNull();
    expect(screen.getByText("Note number 4.").closest("figure")).toHaveFocus();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();

    userEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getAllByRole("figure")).toHaveLength(1);
    expect(screen.getByText("Note number 7.").closest("figure")).toHaveFocus();
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();

    userEvent.click(screen.getByRole("button", { name: /previous/i }));
    expect(screen.getByText("Note number 4.")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("has no pager when one page holds them all", () => {
    wrap(<KindWordsSection items={many.slice(0, 3)} />);
    expect(screen.queryByRole("navigation", { name: "Kind words pages" })).toBeNull();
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

  it("starts with their name from a request link and sends the request id back", async () => {
    createTestimonial.mockResolvedValue({});
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />, "/kind-words?r=0123456789abcdef0123&name=Kofi+Boateng");
    expect(screen.getByLabelText(/^name/i)).toHaveValue("Kofi Boateng");
    await user.type(screen.getByLabelText(/your role/i), "Mentee");
    await user.type(screen.getByLabelText(/your words/i), "Her code reviews made me better.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /^send/i }));
    await waitFor(() => expect(createTestimonial).toHaveBeenCalledTimes(1));
    expect(createTestimonial.mock.calls[0][0]).toMatchObject({
      name: "Kofi Boateng",
      requestId: "0123456789abcdef0123",
    });
  });

  it("ignores a request id that isn't one of ours", async () => {
    createTestimonial.mockResolvedValue({});
    const user = userEvent; // v13: no setup()
    wrap(<KindWordsPage />, "/kind-words?r=not-an-id");
    await user.type(screen.getByLabelText(/^name/i), "Ama");
    await user.type(screen.getByLabelText(/your role/i), "Mentee");
    await user.type(screen.getByLabelText(/your words/i), "She explained things patiently.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /^send/i }));
    await waitFor(() => expect(createTestimonial).toHaveBeenCalledTimes(1));
    expect(createTestimonial.mock.calls[0][0]).not.toHaveProperty("requestId");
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
