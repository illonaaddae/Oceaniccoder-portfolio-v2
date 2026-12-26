/* global DOMException, HTMLAnchorElement */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { DEFAULT_LINKS_PAGE, type LinksPage } from "./model";

const getPublicLinksPage = vi.fn<() => Promise<LinksPage>>();
vi.mock("@/services/api/linksPage", () => ({
  getPublicLinksPage: () => getPublicLinksPage(),
}));
const listRows = vi.fn();
const postJson = vi.fn();
vi.mock("@/services/api/dataApi", () => ({
  listRows: (...args: unknown[]) => listRows(...args),
  postJson: (...args: unknown[]) => postJson(...args),
}));
const createMessage = vi.fn();
vi.mock("@/services/api/messages", () => ({
  createMessage: (...args: unknown[]) => createMessage(...args),
}));
vi.mock("@/utils/analytics/tracker", () => ({ trackEvent: vi.fn() }));
const resetTurnstile = vi.fn();
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({ ref: vi.fn(), token: "tok", error: null, reset: resetTurnstile }),
}));

import LinksPageView from "./LinksPage";

const LINKS_URL = "https://oceaniccoder.dev/links";

const open = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/links"]}>
        <LinksPageView />
      </MemoryRouter>
    </HelmetProvider>,
  );

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const topBar = () => screen.getByRole("banner");

beforeEach(() => {
  getPublicLinksPage.mockReset().mockResolvedValue(DEFAULT_LINKS_PAGE);
  listRows.mockReset().mockResolvedValue({ documents: [], total: 0 });
  postJson.mockReset();
  createMessage.mockReset();
  resetTurnstile.mockReset();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
  document.documentElement.style.overflow = "";
});

describe("Subscribe", () => {
  it("opens a sheet named for the posts, with the line under the title", async () => {
    const user = userEvent;
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Subscribe" }));
    const sheet = screen.getByRole("dialog", { name: "Get my new posts by email" });
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(
      within(sheet).getByText("One email when I publish. Unsubscribe from any email."),
    ).toBeInTheDocument();
    const field = within(sheet).getByLabelText("Your email");
    // The field's error is tied to it, not a live region: focus reads it.
    const error = document.getElementById(field.getAttribute("aria-describedby") ?? "");
    expect(error).not.toHaveAttribute("aria-live");
    expect(error).toBeEmptyDOMElement();
    expect(within(sheet).getByRole("status")).toBeEmptyDOMElement();
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("signs up once, even after two quick clicks, then says so in the live region", async () => {
    const user = userEvent;
    const signup = deferred<{ success: true }>();
    postJson.mockReturnValue(signup.promise);
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Subscribe" }));
    const sheet = screen.getByRole("dialog", { name: "Get my new posts by email" });
    await user.type(within(sheet).getByLabelText("Your email"), "a@b.co");
    const send = within(sheet).getByRole("button", { name: "Subscribe" });
    await user.click(send);
    await user.click(send);
    expect(send).toHaveAttribute("aria-disabled", "true");
    signup.resolve({ success: true });
    const status = within(sheet).getByRole("status");
    await waitFor(() =>
      expect(status).toHaveTextContent("You're in. Check your inbox for a welcome email."),
    );
    expect(postJson).toHaveBeenCalledTimes(1);
    expect(postJson).toHaveBeenCalledWith("/api/newsletter-signup", {
      email: "a@b.co",
      turnstileToken: "tok",
    });
  });

  it("shows the error in words and keeps the email when the sign-up fails", async () => {
    const user = userEvent;
    postJson.mockRejectedValue(new Error("Too many sign-ups. Please try again later."));
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Subscribe" }));
    const sheet = screen.getByRole("dialog", { name: "Get my new posts by email" });
    await user.type(within(sheet).getByLabelText("Your email"), "a@b.co");
    await user.click(within(sheet).getByRole("button", { name: "Subscribe" }));
    const failed = await within(sheet).findByText("Too many sign-ups. Please try again later.");
    // Not about the field: said politely, and the field isn't marked invalid.
    expect(failed.closest('[aria-live="polite"]')).not.toBeNull();
    expect(within(sheet).getByLabelText("Your email")).not.toHaveAttribute("aria-invalid");
    expect(within(sheet).getByLabelText("Your email")).toHaveValue("a@b.co");
    expect(resetTurnstile).toHaveBeenCalled();
  });

  it("asks for an email before posting anything", async () => {
    const user = userEvent;
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Subscribe" }));
    const sheet = screen.getByRole("dialog", { name: "Get my new posts by email" });
    await user.click(within(sheet).getByRole("button", { name: "Subscribe" }));
    expect(within(sheet).getByText("Enter your email address.")).toBeInTheDocument();
    // Focus goes to the field, which reads its error through aria-describedby.
    const field = within(sheet).getByLabelText("Your email");
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Enter your email address.");
    expect(postJson).not.toHaveBeenCalled();
  });
});

describe("Send me a message", () => {
  async function fill(user: typeof userEvent) {
    await user.click(await screen.findByRole("button", { name: /Send me a message/ }));
    const sheet = screen.getByRole("dialog", { name: "Send me a message" });
    expect(within(sheet).getByText("I'll reply by email.")).toBeInTheDocument();
    await user.type(within(sheet).getByLabelText("Your name"), "Ama");
    await user.type(within(sheet).getByLabelText("Your email"), "ama@example.com");
    await user.type(within(sheet).getByLabelText("Message"), "Hello there");
    return sheet;
  }

  it("sends with the links-page subject, closes, and shows the toast", async () => {
    const user = userEvent;
    createMessage.mockResolvedValue({ $id: "m1" });
    open();
    const sheet = await fill(user);
    await user.click(within(sheet).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(createMessage).toHaveBeenCalledTimes(1);
    expect(createMessage).toHaveBeenCalledWith(
      {
        name: "Ama",
        email: "ama@example.com",
        subject: "From my links page",
        message: "Hello there",
      },
      "tok",
    );
    const toast = screen.getByText("Message sent. I'll reply by email.");
    expect(toast.closest("[aria-live]")).not.toBeNull();
  });

  it("sends once after two quick clicks, with Send marked disabled meanwhile", async () => {
    const user = userEvent;
    const sent = deferred<{ $id: string }>();
    createMessage.mockReturnValue(sent.promise);
    open();
    const sheet = await fill(user);
    const send = within(sheet).getByRole("button", { name: "Send" });
    await user.click(send);
    await user.click(send);
    expect(send).toHaveAttribute("aria-disabled", "true");
    sent.resolve({ $id: "m1" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(createMessage).toHaveBeenCalledTimes(1);
  });

  it("resets the spam check after a failed send, so the retry gets a fresh token", async () => {
    const user = userEvent;
    createMessage.mockRejectedValue(new Error("Too many messages. Please try again later."));
    open();
    const sheet = await fill(user);
    await user.click(within(sheet).getByRole("button", { name: "Send" }));
    await within(sheet).findByText("Too many messages. Please try again later.");
    expect(resetTurnstile).toHaveBeenCalledTimes(1);
  });

  it("stays open with the typed text when sending fails", async () => {
    const user = userEvent;
    createMessage.mockRejectedValue(new Error("Too many messages. Please try again later."));
    open();
    const sheet = await fill(user);
    await user.click(within(sheet).getByRole("button", { name: "Send" }));
    expect(
      await within(sheet).findByText("Too many messages. Please try again later."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Send me a message" })).toBeInTheDocument();
    expect(within(sheet).getByLabelText("Your name")).toHaveValue("Ama");
    expect(within(sheet).getByLabelText("Message")).toHaveValue("Hello there");
  });
});

describe("Share", () => {
  it("uses the phone's share sheet when there is one", async () => {
    const user = userEvent;
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Share my links" }));
    expect(share).toHaveBeenCalledWith({ url: LINKS_URL });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does nothing when the visitor cancels the phone's share sheet", async () => {
    const user = userEvent;
    const share = vi.fn().mockRejectedValue(new DOMException("cancelled", "AbortError"));
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Share my links" }));
    expect(share).toHaveBeenCalledWith({ url: LINKS_URL });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("falls back to the sheet when the phone's share fails", async () => {
    const user = userEvent;
    const share = vi.fn().mockRejectedValue(new Error("not allowed"));
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Share my links" }));
    expect(await screen.findByRole("dialog", { name: "Share my links" })).toBeInTheDocument();
  });

  it("without a share sheet, shows the QR and copies the link", async () => {
    const user = userEvent;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Share my links" }));
    const sheet = screen.getByRole("dialog", { name: "Share my links" });
    expect(within(sheet).getByText("Scan, or copy the link")).toBeInTheDocument();
    const qr = await within(sheet).findByRole("img", { name: /QR code/ });
    expect(qr.tagName.toLowerCase()).toBe("svg");
    // Dark on light in both themes: the tile takes the light theme's tokens.
    expect(qr.closest('[data-mode="light"]')).toHaveClass("lk-qr-tile");
    expect(qr.querySelector("path")?.getAttribute("d")).toMatch(/^M/);
    await user.click(within(sheet).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(LINKS_URL);
    // Said once, inside the modal sheet; the toast outside it is only seen.
    const said = await within(sheet).findByRole("status");
    await waitFor(() => expect(said).toHaveTextContent("Link copied"));
    const toast = document.querySelector(".lk-toast");
    expect(toast).toHaveTextContent("Link copied");
    expect(toast).toHaveAttribute("aria-hidden", "true");
  });

  it("says in the sheet when the link couldn't be copied", async () => {
    const user = userEvent;
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open();
    await user.click(screen.getByRole("button", { name: "QR code" }));
    const sheet = screen.getByRole("dialog", { name: "Share my links" });
    await user.click(within(sheet).getByRole("button", { name: "Copy" }));
    const said = within(sheet).getByRole("status");
    await waitFor(() =>
      expect(said).toHaveTextContent("Couldn't copy. Select the link and copy it."),
    );
    expect(said).toHaveAttribute("aria-live", "polite");
  });

  it("opens the QR sheet from the footer even when the phone can share", async () => {
    const user = userEvent;
    const share = vi.fn();
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    open();
    await user.click(screen.getByRole("button", { name: "QR code" }));
    const sheet = screen.getByRole("dialog", { name: "Share my links" });
    expect(await within(sheet).findByRole("img", { name: /QR code/ })).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();
  });
});

describe("Save contact", () => {
  it("downloads illona-addae.vcf", async () => {
    const user = userEvent;
    const createObjectURL = vi.fn(() => "blob:card");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    let saved: HTMLAnchorElement | null = null;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = this;
    });
    open();
    await user.click(screen.getByRole("button", { name: "Save contact" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(saved!.download).toBe("illona-addae.vcf");
    expect(saved!.href).toBe("blob:card");
    const blob = (createObjectURL.mock.calls[0] as unknown[])[0] as Blob;
    expect(blob.type).toBe("text/vcard");
    click.mockRestore();
  });
});

describe("every sheet", () => {
  it.each([
    ["Subscribe", "Get my new posts by email"],
    ["QR code", "Share my links"],
    ["Send me a message", "Send me a message"],
  ])("%s: Escape closes it and focus goes back to the button", async (button, name) => {
    const user = userEvent;
    open();
    const opener = await screen.findByRole("button", { name: new RegExp(`^${button}`) });
    await user.click(opener);
    const sheet = screen.getByRole("dialog", { name });
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("keeps Tab inside a form sheet", async () => {
    const user = userEvent;
    open();
    await user.click(within(topBar()).getByRole("button", { name: "Subscribe" }));
    const sheet = screen.getByRole("dialog", { name: "Get my new posts by email" });
    const field = within(sheet).getByLabelText("Your email");
    const close = within(sheet).getByRole("button", { name: "Close" });
    await user.tab();
    expect(field).toHaveFocus();
    await user.tab();
    expect(within(sheet).getByRole("button", { name: "Subscribe" })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(field).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
  });

  it("sends focus to main when the opener is gone by the time it closes", async () => {
    const user = userEvent;
    const saved = deferred<LinksPage>();
    getPublicLinksPage.mockReturnValue(saved.promise);
    open();
    await user.click(screen.getByRole("button", { name: /Send me a message/ }));
    expect(screen.getByRole("dialog", { name: "Send me a message" })).toBeInTheDocument();
    // The saved page names the message block differently, so React replaces its button.
    await act(async () => {
      saved.resolve({
        ...DEFAULT_LINKS_PAGE,
        sections: DEFAULT_LINKS_PAGE.sections.map((s) =>
          s.id === "message" ? { ...s, id: "say-hi" } : s,
        ),
      });
    });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.getElementById("rd-main")).toHaveFocus();
  });

  it("keeps Tab inside the open sheet", async () => {
    const user = userEvent;
    open();
    await user.click(screen.getByRole("button", { name: "QR code" }));
    const sheet = screen.getByRole("dialog", { name: "Share my links" });
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(sheet).toContainElement(document.activeElement as HTMLElement);
    }
    await user.tab({ shift: true });
    expect(sheet).toContainElement(document.activeElement as HTMLElement);
  });
});
