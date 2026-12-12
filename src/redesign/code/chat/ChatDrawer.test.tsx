import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
  reset: { calls: [] as string[] },
}));

vi.mock("./useChat", () => ({ useChat: () => h.state }));
vi.mock("@/hooks/useTurnstile", () => ({
  useTurnstile: () => ({
    ref: () => {},
    token: null,
    error: null,
    reset: () => h.reset.calls.push("reset"),
  }),
}));

let ask: Mock<(q: string) => Promise<void>>;
let clear: Mock<() => void>;

function setMedia({ narrow = false, reduced = false } = {}) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("max-width") ? narrow : query.includes("reduce") ? reduced : false,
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
    <MemoryRouter initialEntries={["/new/code"]}>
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
  ask = vi.fn((q: string) => {
    h.reset.calls.push(`ask:${q}`);
    return Promise.resolve();
  });
  h.reset.calls = [];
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

  it("on a narrow screen (matchMedia max-width 600px) the dialog is aria-modal and Tab wraps inside it", () => {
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
    expect(link).toHaveAttribute("href", "/new/code/projects/west-africa-wander");
    expect(screen.getByRole("link", { name: /page\s*Projects/ })).toHaveAttribute(
      "href",
      "/new/code/projects",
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
        expect(hello).toHaveAttribute("href", "/new/code/hello");
      } else {
        expect(hello).toBeNull();
      }
    }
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

  it("retrying while the spam check is still needed resets Turnstile before asking", () => {
    setChat({
      needsCheck: true,
      turns: [{ id: "t1", question: "Hi?", error: { kind: "down", message: "Down." } }],
    });
    openDrawer();
    fireEvent.click(screen.getByRole("button", { name: /^Try again/ }));
    expect(h.reset.calls).toEqual(["reset", "ask:Hi?"]);
  });

  it("does not reset Turnstile when the chat token is still good", () => {
    setChat({
      needsCheck: false,
      turns: [{ id: "t1", question: "Hi?", error: { kind: "busy", message: "Busy." } }],
    });
    openDrawer();
    fireEvent.click(screen.getByRole("button", { name: /^Try again/ }));
    expect(h.reset.calls).toEqual(["ask:Hi?"]);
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
