/* global DOMRect */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ChatTurn } from "./useChat";
import ChatDrawer from "./ChatDrawer";

const h = vi.hoisted(() => ({
  state: {
    turns: [] as unknown[],
    thinking: false,
    pending: null as string | null,
    needsCheck: false,
    ask: (() => Promise.resolve()) as (q: string) => Promise<void>,
    clear: (() => {}) as () => void,
  },
}));

vi.mock("./useChat", () => ({ useChat: () => h.state }));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({
    ref: () => {},
    token: null,
    error: null,
    reset: () => {},
  }),
}));

let ask: Mock<(q: string) => Promise<void>>;
let clear: Mock<() => void>;

/** A viewport `width` wide (narrow: a 390px phone); max-width queries match by it. */
function setMedia({ narrow = false, reduced = false, width = narrow ? 390 : 1280 } = {}) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: /max-width:\s*(\d+)px/.test(query)
      ? width <= Number(/max-width:\s*(\d+)px/.exec(query)?.[1])
      : query.includes("reduce")
        ? reduced
        : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function setChat(next: Partial<typeof h.state> & { turns?: ChatTurn[] }) {
  Object.assign(h.state, next);
}

function ui() {
  return (
    <MemoryRouter initialEntries={["/"]}>
      <a href="/blog">Read the blog</a>
      <ChatDrawer />
    </MemoryRouter>
  );
}

function openDrawer() {
  const view = render(ui());
  fireEvent.click(screen.getByRole("button", { name: "Ask about Illona" }));
  return view;
}

const field = () => screen.getByRole("textbox", { name: "Your question" });
const dialog = () => screen.getByRole("dialog", { name: "Ask about my work" });

beforeEach(() => {
  ask = vi.fn((_q: string) => Promise.resolve());
  clear = vi.fn(() => {});
  setChat({ turns: [], thinking: false, pending: null, needsCheck: false, ask, clear });
  setMedia();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ChatDrawer", () => {
  it('launcher shows ">_ Ask about Illona", opens the dialog named "Ask about my work", hides while open', () => {
    render(ui());
    const launcher = screen.getByRole("button", { name: "Ask about Illona" });
    expect(launcher).toHaveTextContent(/^>_\s*Ask about Illona$/);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(launcher);
    expect(dialog()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask about Illona" })).not.toBeInTheDocument();
    expect(dialog()).toHaveTextContent("AI answers from this site");
    expect(dialog()).toHaveTextContent(
      "Ask about my projects, stack or experience. Answers can be wrong.",
    );
    expect(field()).toHaveAttribute("placeholder", "Ask about my projects or stack");
    expect(field()).toHaveAttribute("maxLength", "1000");
  });

  it("launcher words sit in their own label span, so a phone post can hide them and keep the name", () => {
    render(ui());
    const launcher = screen.getByRole("button", { name: "Ask about Illona" });
    expect(launcher.querySelector(".c-chat-launch-label")).toHaveTextContent(/^Ask about Illona$/);
  });

  it("focus moves to the question field on open; Escape closes and focus returns to the launcher", () => {
    openDrawer();
    expect(field()).toHaveFocus();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask about Illona" })).toHaveFocus();
  });

  it("the close button closes and returns focus to the launcher", () => {
    openDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask about Illona" })).toHaveFocus();
  });

  it("on a phone the dialog is aria-modal and Tab wraps inside it", () => {
    setMedia({ narrow: true });
    openDrawer();
    expect(dialog()).toHaveAttribute("aria-modal", "true");
    const first = screen.getByRole("button", { name: "Close" });
    const last = screen.getByRole("button", { name: "Ask" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("on a wide screen the dialog is not modal", () => {
    openDrawer();
    expect(dialog()).not.toHaveAttribute("aria-modal");
  });

  it("up to 1024px wide the drawer is modal like the phone sheet: aria-modal, Tab wrap, page scroll locked", () => {
    setMedia({ width: 1024 });
    const { unmount } = openDrawer();
    expect(dialog()).toHaveAttribute("aria-modal", "true");
    const first = screen.getByRole("button", { name: "Close" });
    const last = screen.getByRole("button", { name: "Ask" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("at 1025px the drawer is not modal and the page still scrolls", () => {
    setMedia({ width: 1025 });
    openDrawer();
    expect(dialog()).not.toHaveAttribute("aria-modal");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("Escape with focus on the page closes the drawer and leaves focus where it was", () => {
    openDrawer();
    const pageLink = screen.getByRole("link", { name: "Read the blog" });
    pageLink.focus();
    fireEvent.keyDown(pageLink, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(pageLink).toHaveFocus();
  });

  it("Escape the page already handled (defaultPrevented) leaves the drawer open", () => {
    openDrawer();
    const pageLink = screen.getByRole("link", { name: "Read the blog" });
    pageLink.focus();
    pageLink.addEventListener("keydown", (e) => e.preventDefault(), { once: true });
    fireEvent.keyDown(pageLink, { key: "Escape" });
    expect(dialog()).toBeInTheDocument();
  });

  it("submitting calls ask with the text; the field clears; send is disabled while thinking", () => {
    const { rerender } = openDrawer();
    fireEvent.change(field(), { target: { value: "What do you build?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(ask).toHaveBeenCalledWith("What do you build?");
    expect(field()).toHaveValue("");

    fireEvent.submit(field().closest("form") as HTMLFormElement);
    expect(ask).toHaveBeenCalledTimes(1); // empty sends do nothing

    setChat({ thinking: true, pending: "What do you build?" });
    rerender(ui());
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });

  it("thinking shows the pending question and the thinking line", () => {
    setChat({ thinking: true, pending: "What's your stack?" });
    openDrawer();
    const log = within(dialog()).getByRole("list", { name: "Conversation" });
    expect(log).toHaveTextContent("What's your stack?");
    expect(within(log).getByText(/thinking/i)).toBeInTheDocument();
  });

  it('an answer renders its paragraphs and source links ("case study" + label) to BASE + path', () => {
    setChat({
      turns: [
        {
          id: "t1",
          question: "What have you shipped?",
          answer: "Illona built West Africa Wander.\n\nShe also built Craigtec.",
          sources: [
            {
              id: "wa",
              kind: "case study",
              label: "West Africa Wander",
              path: "projects/west-africa-wander",
            },
            { id: "projects", kind: "page", label: "Projects", path: "projects" },
          ],
        },
      ],
    });
    openDrawer();
    expect(screen.getByText("Illona built West Africa Wander.").tagName).toBe("P");
    expect(screen.getByText("She also built Craigtec.").tagName).toBe("P");
    const link = screen.getByRole("link", { name: /case study\s*West Africa Wander/ });
    expect(link).toHaveAttribute("href", "/projects/west-africa-wander");
    expect(screen.getByRole("link", { name: /page\s*Projects/ })).toHaveAttribute(
      "href",
      "/projects",
    );
  });

  it("an answer containing <img src=x onerror=alert(1)> renders as text (no img element)", () => {
    const evil = "<img src=x onerror=alert(1)>";
    setChat({ turns: [{ id: "t1", question: "hi", answer: evil }] });
    openDrawer();
    expect(dialog().querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText(evil)).toBeInTheDocument();
  });

  it("the aria-live region receives the full answer once; the typed copy is aria-hidden", () => {
    const { rerender } = openDrawer();
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent("");
    const answer = "Illona is a software engineer in Accra.";
    setChat({ turns: [{ id: "t1", question: "Who are you?", answer }] });
    rerender(ui());
    expect(live).toHaveTextContent(answer);
    expect(within(live).getAllByText(answer)).toHaveLength(1);
    const typed = dialog().querySelector(".c-chat-answer");
    expect(typed).toHaveAttribute("aria-hidden", "true");
  });

  it("reduced motion skips the typing", () => {
    setMedia({ reduced: true });
    const { rerender } = openDrawer();
    const answer = "Illona is a software engineer in Accra.";
    setChat({ turns: [{ id: "t1", question: "Who are you?", answer }] });
    rerender(ui());
    const typed = dialog().querySelector(".c-chat-answer");
    expect(typed).not.toHaveAttribute("aria-hidden");
    expect(typed).toHaveTextContent(answer);
  });

  it("chips show at start, hide once asked", () => {
    const { rerender } = openDrawer();
    for (const chip of ["What's your stack?", "Walk me through a project", "How do I reach you?"]) {
      expect(screen.getByRole("button", { name: chip })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "What's your stack?" }));
    expect(ask).toHaveBeenCalledWith("What's your stack?");

    setChat({ turns: [{ id: "t1", question: "What's your stack?", answer: "React." }] });
    rerender(ui());
    expect(screen.queryByRole("button", { name: "What's your stack?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Walk me through a project" })).toBeInTheDocument();
  });

  it('each error kind renders its line; daily and down include a "Say hello" link', () => {
    const turns: ChatTurn[] = [
      { id: "v", question: "q1", error: { kind: "verify", message: "Please do the check." } },
      { id: "b", question: "q2", error: { kind: "busy", message: "Too many questions." } },
      { id: "d", question: "q3", error: { kind: "daily", message: "Out of answers today." } },
      { id: "n", question: "q4", error: { kind: "down", message: "Not available right now." } },
    ];
    setChat({ turns });
    openDrawer();
    for (const t of turns) {
      const line = screen.getByText(t.error!.message).closest("li") as HTMLElement;
      const hello = within(line).queryByRole("link", { name: "Say hello" });
      if (t.error!.kind === "daily" || t.error!.kind === "down") {
        expect(hello).toHaveAttribute("href", "/hello");
      } else {
        expect(hello).toBeNull();
      }
    }
  });

  it('a message that already names "Say hello" links those words instead of repeating them', () => {
    const message =
      "The assistant has reached its limit for today. You can still reach Illona through Say hello.";
    setChat({ turns: [{ id: "d", question: "q", error: { kind: "daily", message } }] });
    openDrawer();
    const line = screen.getByRole("link", { name: "Say hello" }).closest("li") as HTMLElement;
    expect(within(line).getAllByRole("link", { name: "Say hello" })).toHaveLength(1);
    expect(line.textContent?.replace(/\s+/g, " ").trim()).toBe(message);
  });

  it("the field stays clear after a failure; Try again re-asks that question", () => {
    const { rerender } = openDrawer();
    fireEvent.change(field(), { target: { value: "Are you free?" } });
    fireEvent.submit(field().closest("form") as HTMLFormElement);
    setChat({
      turns: [{ id: "t1", question: "Are you free?", error: { kind: "down", message: "Down." } }],
    });
    rerender(ui());
    expect(field()).toHaveValue("");
    const retry = screen.getByRole("button", { name: /^Try again/ });
    expect(retry).toHaveTextContent("Try again");
    fireEvent.click(retry);
    expect(ask).toHaveBeenLastCalledWith("Are you free?");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(field()).toHaveFocus();
  });

  it("no Try again for the daily limit, or while a question is waiting", () => {
    setChat({
      turns: [{ id: "t1", question: "q", error: { kind: "daily", message: "Out today." } }],
    });
    const { rerender } = openDrawer();
    expect(screen.queryByRole("button", { name: /^Try again/ })).toBeNull();
    setChat({
      turns: [{ id: "t1", question: "q", error: { kind: "busy", message: "Too many." } }],
      thinking: true,
      pending: "next",
    });
    rerender(ui());
    expect(screen.queryByRole("button", { name: /^Try again/ })).toBeNull();
  });

  it("on a narrow screen, sending from a chip keeps focus in the sheet (on the field)", () => {
    setMedia({ narrow: true });
    const { rerender } = openDrawer();
    const chip = screen.getByRole("button", { name: "What's your stack?" });
    chip.focus();
    fireEvent.click(chip);
    setChat({ thinking: true, pending: "What's your stack?" });
    rerender(ui());
    expect(screen.queryByRole("button", { name: "What's your stack?" })).toBeNull();
    expect(field()).toHaveFocus();
  });

  it("sending with the Ask button moves focus to the field before it is disabled", () => {
    const { rerender } = openDrawer();
    fireEvent.change(field(), { target: { value: "Hello" } });
    const send = screen.getByRole("button", { name: "Ask" });
    send.focus();
    fireEvent.click(send);
    setChat({ thinking: true, pending: "Hello" });
    rerender(ui());
    expect(field()).toHaveFocus();
  });

  it("the live region sits inside the dialog from the moment it opens", () => {
    openDrawer();
    const live = within(dialog()).getByRole("status");
    expect(live).toBeEmptyDOMElement();
  });

  it("icon buttons show a visible tooltip with their name; Clear chat only once there are turns", () => {
    const { rerender } = openDrawer();
    expect(screen.queryByRole("button", { name: "Clear chat" })).toBeNull();
    const closeBtn = screen.getByRole("button", { name: "Close" });
    expect(closeBtn.querySelector(".c-chat-tip")).toHaveTextContent("Close");
    setChat({ turns: [{ id: "t1", question: "q", answer: "a" }] });
    rerender(ui());
    const clearBtn = screen.getByRole("button", { name: "Clear chat" });
    expect(clearBtn.querySelector(".c-chat-tip")).toHaveTextContent("Clear chat");
  });

  it("shows the spam check only while needsCheck", () => {
    setChat({ needsCheck: true });
    const { rerender } = openDrawer();
    expect(dialog().querySelector(".c-chat-turnstile")).not.toBeNull();
    setChat({ needsCheck: false });
    rerender(ui());
    expect(dialog().querySelector(".c-chat-turnstile")).toBeNull();
  });

  it("clear button calls clear", () => {
    setChat({ turns: [{ id: "t1", question: "q", answer: "a" }] });
    openDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Clear chat" }));
    expect(clear).toHaveBeenCalledTimes(1);
  });

  const withSource = (): ChatTurn[] => [
    {
      id: "t1",
      question: "Show me a project",
      answer: "Here.",
      sources: [{ id: "about", kind: "page", label: "About", path: "about" }],
    },
  ];

  it("clicking a source on a narrow screen closes the drawer", () => {
    setMedia({ narrow: true });
    setChat({ turns: withSource() });
    openDrawer();
    fireEvent.click(screen.getByRole("link", { name: /About/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clicking a source on a wide screen keeps the drawer open", () => {
    setChat({ turns: withSource() });
    openDrawer();
    fireEvent.click(screen.getByRole("link", { name: /About/ }));
    expect(dialog()).toBeInTheDocument();
  });
});

/** Moves focus to the page's main on a route change, as useRouteFocus does. */
function RouteFocus() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById("main")?.focus();
  }, [pathname]);
  return null;
}

function routedUi() {
  return (
    <MemoryRouter initialEntries={["/"]}>
      <RouteFocus />
      <main id="main" tabIndex={-1}>
        <Link to="/blog">Blog</Link>
      </main>
      <ChatDrawer />
    </MemoryRouter>
  );
}

describe("ChatDrawer outside taps and page changes", () => {
  const launcher = () => screen.queryByRole("button", { name: "Ask about Illona" });

  it("at 768px a pointerdown on the page closes the drawer, unlocks the page and leaves focus alone", () => {
    setMedia({ width: 768 });
    openDrawer();
    expect(document.documentElement.style.overflow).toBe("hidden");
    const pageLink = screen.getByRole("link", { name: "Read the blog" });
    fireEvent.pointerDown(pageLink);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe("");
    expect(launcher()).toBeInTheDocument();
    expect(launcher()).not.toHaveFocus();
  });

  it("at 1024px a pointerdown outside closes it too; one inside the drawer keeps it open", () => {
    setMedia({ width: 1024 });
    openDrawer();
    fireEvent.pointerDown(field());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Close" }));
    expect(dialog()).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a pointerdown then click on the launcher opens the drawer once (no double toggle)", () => {
    setMedia({ width: 768 });
    render(ui());
    const button = screen.getByRole("button", { name: "Ask about Illona" });
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(dialog()).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("at 1280px a pointerdown on the page leaves the drawer open (non-modal beside the page)", () => {
    openDrawer();
    fireEvent.pointerDown(screen.getByRole("link", { name: "Read the blog" }));
    expect(dialog()).toBeInTheDocument();
  });

  it("at 768px a page change closes the drawer and keeps focus where navigation put it", () => {
    setMedia({ width: 768 });
    render(routedUi());
    fireEvent.click(screen.getByRole("button", { name: "Ask about Illona" }));
    expect(document.documentElement.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("link", { name: "Blog" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.getElementById("main")).toHaveFocus();
  });

  it("at 1280px a page change keeps the drawer open", () => {
    render(routedUi());
    fireEvent.click(screen.getByRole("button", { name: "Ask about Illona" }));
    fireEvent.click(screen.getByRole("link", { name: "Blog" }));
    expect(dialog()).toBeInTheDocument();
  });
});

describe("ChatDrawer, room beside the page and announcements", () => {
  function inPage() {
    return render(
      <MemoryRouter initialEntries={["/"]}>
        <div className="rd code" data-testid="page">
          <a href="/blog">Read the blog</a>
          <ChatDrawer />
        </div>
      </MemoryRouter>,
    );
  }

  it("marks the page while the drawer is open, so the page can make room beside it", () => {
    inPage();
    const page = screen.getByTestId("page");
    expect(page).not.toHaveAttribute("data-chat");
    fireEvent.click(screen.getByRole("button", { name: "Ask about Illona" }));
    expect(page).toHaveAttribute("data-chat", "open");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(page).not.toHaveAttribute("data-chat");
  });

  it("says Thinking… in the dialog's live region while a question waits", () => {
    setChat({ thinking: true, pending: "What's your stack?" });
    openDrawer();
    expect(within(dialog()).getByRole("status")).toHaveTextContent("Thinking…");
  });

  it("Escape while an icon button's tooltip shows hides only the tooltip; the next Escape closes", () => {
    openDrawer();
    const closeBtn = screen.getByRole("button", { name: "Close" });
    closeBtn.focus();
    fireEvent.keyDown(closeBtn, { key: "Escape" });
    expect(dialog()).toBeInTheDocument();
    expect(closeBtn).toHaveAttribute("data-tip-off");
    fireEvent.keyDown(closeBtn, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a hidden tooltip shows again once focus leaves its button", () => {
    openDrawer();
    const closeBtn = screen.getByRole("button", { name: "Close" });
    closeBtn.focus();
    fireEvent.keyDown(closeBtn, { key: "Escape" });
    fireEvent.blur(closeBtn);
    expect(closeBtn).not.toHaveAttribute("data-tip-off");
  });
});

describe("ChatDrawer log scrolling", () => {
  // jsdom has no layout: the log sits at 100px, the first question line at
  // 500px and any later one at 900px, so the newest question's top is 800px down.
  let scrollTo: Mock;
  beforeEach(() => {
    scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      let top = 0;
      if (this.classList.contains("c-chat-log")) top = 100;
      else if (this.classList.contains("c-chat-line-in"))
        top = this.textContent?.includes("first") ? 500 : 900;
      return {
        top,
        bottom: top + 40,
        left: 0,
        right: 0,
        width: 0,
        height: 40,
        x: 0,
        y: top,
      } as DOMRect;
    });
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
  });

  const first: ChatTurn = { id: "t1", question: "first question", answer: "One." };
  const second: ChatTurn = { id: "t2", question: "second question", answer: "Two." };

  it("a new turn scrolls its question line to the top of the log, smoothly", () => {
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    scrollTo.mockClear();
    setChat({ turns: [first, second] });
    rerender(ui());
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: "smooth" });
  });

  it("the pending question line scrolls to the top as soon as it shows", () => {
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    scrollTo.mockClear();
    setChat({ thinking: true, pending: "second question" });
    rerender(ui());
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: "smooth" });
  });

  it("with reduced motion the scroll jumps (behavior auto)", () => {
    setMedia({ reduced: true });
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    scrollTo.mockClear();
    setChat({ turns: [first, second] });
    rerender(ui());
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: "auto" });
  });

  it("opening shows the latest question at once", () => {
    setChat({ turns: [first, second] });
    openDrawer();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: "auto" });
  });

  it("the line after the newest question reserves the log's height, so the question can reach the top", () => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains("c-chat-log") ? 600 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains("c-chat-line-in") ? 50 : 0;
    });
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    setChat({ turns: [first], thinking: true, pending: "second question" });
    rerender(ui());
    const thinkingLine = screen.getByText(/thinking/).closest("li") as HTMLElement;
    expect(thinkingLine.style.minHeight).toBe("550px");
    setChat({ turns: [first, second], thinking: false, pending: null });
    rerender(ui());
    const lines = dialog().querySelectorAll<HTMLElement>(".c-chat-line-out");
    expect(lines[lines.length - 1].style.minHeight).toBe("550px");
    // Only the newest answer keeps the room.
    expect(lines[0].style.minHeight).toBe("");
  });

  it("an error under the newest question keeps its own size; the room is blank space below it", () => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains("c-chat-log") ? 600 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("c-chat-line-in")) return 50;
      return this.classList.contains("c-chat-line-info") ? 80 : 0;
    });
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    const failed: ChatTurn = {
      id: "e",
      question: "How do I reach you?",
      error: { kind: "down", message: "The assistant isn't available right now." },
    };
    setChat({ turns: [first, failed] });
    rerender(ui());
    const errorLine = dialog().querySelector(".c-chat-error")?.closest("li") as HTMLElement;
    // Not stretched (its tint and Try again stay together)...
    expect(errorLine.style.minHeight).toBe("");
    // ...the rest of the log's height sits under it as plain space.
    expect(errorLine.style.marginBottom).toBe("470px");
    // A later answer takes the room back from it.
    setChat({ turns: [first, failed, second] });
    rerender(ui());
    expect(errorLine.style.marginBottom).toBe("");
  });

  it("when the log resizes (a phone keyboard closing) the reserved room follows, without scrolling", () => {
    let logHeight = 600;
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains("c-chat-log") ? logHeight : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains("c-chat-line-in") ? 50 : 0;
    });
    const observers: { cb: () => void; targets: Element[]; off: boolean }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        o: { cb: () => void; targets: Element[]; off: boolean };
        constructor(cb: () => void) {
          this.o = { cb, targets: [], off: false };
          observers.push(this.o);
        }
        observe(el: Element) {
          this.o.targets.push(el);
        }
        unobserve() {}
        disconnect() {
          this.o.off = true;
        }
      },
    );
    try {
      setChat({ turns: [first] });
      const { rerender } = openDrawer();
      setChat({ turns: [first, second] });
      rerender(ui());
      const lines = () => dialog().querySelectorAll<HTMLElement>(".c-chat-line-out");
      const newest = () => lines()[lines().length - 1];
      expect(newest().style.minHeight).toBe("550px");
      scrollTo.mockClear();

      const log = dialog().querySelector(".c-chat-log");
      const live = observers.filter((o) => !o.off && o.targets.includes(log as Element));
      expect(live.length).toBeGreaterThan(0);
      logHeight = 400;
      act(() => live.forEach((o) => o.cb()));
      expect(newest().style.minHeight).toBe("350px");
      expect(lines()[0].style.minHeight).toBe("");
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("re-renders while the answer types never scroll again (the reader's own scrolling stands)", () => {
    setChat({ turns: [first] });
    const { rerender } = openDrawer();
    setChat({ turns: [first, second] });
    rerender(ui());
    scrollTo.mockClear();
    rerender(ui());
    rerender(ui());
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
