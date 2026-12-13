import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createMessage = vi.hoisted(() => vi.fn());
const reset = vi.hoisted(() => vi.fn());
const widget = vi.hoisted<{ token: string | null; error: string | null }>(() => ({
  token: "tok",
  error: null,
}));

vi.mock("../../services/api", () => ({ createMessage }));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ ref: vi.fn(), token: widget.token, error: widget.error, reset }),
}));
// Mirror ContactForm.test.jsx: the 3-second human-fill guard has its own rules.
vi.mock("../../components/Contact/validateForm", () => ({
  validateForm: () => ({ valid: true }),
}));

const { default: HelloPage } = await import("../HelloPage");

function renderHello(route = "/hello") {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[route]}>
        <HelloPage />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

function fillValidFields({
  name = "Ada Lovelace",
  email = "ada@example.com",
  subject = "",
  message = "Reaching out about a frontend engineering role on our team.",
} = {}) {
  fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: email } });
  if (subject) {
    fireEvent.change(screen.getByLabelText(/^subject/i), { target: { value: subject } });
  }
  fireEvent.change(screen.getByLabelText(/^message/i), { target: { value: message } });
}

describe("HelloPage", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createMessage.mockReset();
    reset.mockReset();
    widget.token = "tok";
    widget.error = null;
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the Say hello heading, reply promise, email link, booking link, and audience-first topics without freelance copy", () => {
    const { container } = renderHello();

    expect(screen.getByRole("heading", { level: 1, name: "Say hello." })).toBeInTheDocument();
    expect(container.textContent).toMatch(/within 24 hours/i);
    expect(container.textContent).not.toMatch(/freelance|client/i);

    const emailLink = screen.getByRole("link", { name: "hello@oceaniccoder.dev" });
    expect(emailLink).toHaveAttribute("href", "mailto:hello@oceaniccoder.dev");

    const bookLink = screen.getByRole("link", { name: /book a call/i });
    expect(bookLink).toHaveAttribute("href", "/book");

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(4);
    expect(screen.getByRole("radio", { name: "Role or hiring" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Collaboration" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Speaking or mentoring" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Other" })).not.toBeChecked();
  });

  it("pre-selects Collaboration when opened with ?about=project", () => {
    renderHello("/hello?about=project");

    expect(screen.getByRole("radio", { name: "Collaboration" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Role or hiring" })).not.toBeChecked();
  });

  it("validates fields, ties errors via aria-describedby, and focuses the first invalid input", () => {
    renderHello();

    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    const nameInput = screen.getByLabelText(/^name/i);
    const emailInput = screen.getByLabelText(/^email/i);
    const messageInput = screen.getByLabelText(/^message/i);

    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAccessibleDescription("Enter your name.");
    expect(nameInput).toHaveFocus();

    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(emailInput).toHaveAccessibleDescription("Enter your email address.");

    expect(messageInput).toHaveAttribute("aria-invalid", "true");
    expect(messageInput).toHaveAccessibleDescription(/write a short message/i);

    expect(createMessage).not.toHaveBeenCalled();
  });

  it("submits only the existing contact fields through submitContactForm and announces sending then sent", async () => {
    let finishSave!: (value: unknown) => void;
    createMessage.mockReturnValue(
      new Promise((resolve) => {
        finishSave = resolve;
      }),
    );

    renderHello();
    const form = screen.getByRole("form", { name: /send a message/i });
    fillValidFields();

    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(within(form).getByRole("status")).toHaveTextContent(/sending your message/i);
    expect(screen.getByRole("button", { name: /sending/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    finishSave({});

    await waitFor(() => {
      expect(within(form).getByRole("status")).toHaveTextContent(/received your message/i);
    });
    expect(createMessage).toHaveBeenCalledWith(
      {
        name: "Ada Lovelace",
        email: "ada@example.com",
        subject: "Role or hiring",
        message: "Reaching out about a frontend engineering role on our team.",
        status: "new",
      },
      "tok",
      { signal: expect.any(AbortSignal) },
    );
    expect(reset).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^name/i)).toHaveValue("");
    expect(screen.getByLabelText(/^message/i)).toHaveValue("");
  });

  it("while sending, the button and fields keep focus (aria-disabled, read-only) and a second press sends nothing", async () => {
    createMessage.mockReturnValue(new Promise(() => {}));
    renderHello();
    fillValidFields();
    const message = screen.getByLabelText(/^message/i);
    message.focus();
    fireEvent.submit(screen.getByRole("form", { name: /send a message/i }));

    const sending = screen.getByRole("button", { name: /sending/i });
    expect(sending).not.toBeDisabled();
    expect(sending).toHaveAttribute("aria-disabled", "true");
    expect(message).not.toBeDisabled();
    expect(message).toHaveAttribute("readonly");
    expect(message).toHaveFocus();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
      expect(radio).toHaveAttribute("aria-disabled", "true");
    }
    fireEvent.click(screen.getByRole("radio", { name: "Collaboration" }));
    expect(screen.getByRole("radio", { name: "Role or hiring" })).toBeChecked();

    fireEvent.click(sending);
    await waitFor(() => expect(createMessage).toHaveBeenCalledTimes(1));
  });

  it("links the privacy notice inside the site", () => {
    renderHello();
    expect(screen.getByRole("link", { name: "Privacy notice" })).toHaveAttribute(
      "href",
      "/privacy",
    );
  });

  it("combines the chosen topic with an optional custom subject", async () => {
    createMessage.mockResolvedValue({});
    renderHello("/hello?about=project");

    fillValidFields({ subject: "Open-source design system" });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(createMessage).toHaveBeenCalledTimes(1));
    expect(createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Collaboration: Open-source design system",
      }),
      "tok",
      { signal: expect.any(AbortSignal) },
    );
  });

  it("shows server errors in an alert and resets Turnstile only when a token was present", async () => {
    createMessage.mockRejectedValueOnce(new Error("The spam check failed. Please try again."));
    renderHello();

    fillValidFields();
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/the spam check failed\. please try again\./i);
    expect(alert).toHaveTextContent(/hello@oceaniccoder\.dev/i);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("leaves Turnstile alone on error when there was no token yet", async () => {
    widget.token = null;
    createMessage.mockRejectedValueOnce(
      new Error("Please wait for the spam check to finish, then try again."),
    );
    renderHello();

    fillValidFields();
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/wait for the spam check/i);
    expect(reset).not.toHaveBeenCalled();
  });

  it("surfaces Turnstile widget errors cleanly", () => {
    widget.error = "Couldn't load the spam check";
    renderHello();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the spam check");
  });
});
