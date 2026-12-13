import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Turnstile } from "@/hooks/useTurnstile";
import { STORAGE_KEY, useChat } from "./useChat";

function makeTurnstile(token: string | null = "ts-1"): Turnstile {
  return { ref: vi.fn(), token, error: null, reset: vi.fn() };
}

function reply(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const ok = (text = "Hi", extra: Record<string, unknown> = {}) =>
  reply(200, { reply: text, sources: [], ...extra });

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

let fetchMock: ReturnType<typeof vi.fn>;

function bodyOf(call: number) {
  return JSON.parse((fetchMock.mock.calls[call][1] as FetchInit).body as string);
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useChat", () => {
  it("first ask sends turnstileToken, later asks send the returned chatToken", async () => {
    fetchMock.mockResolvedValueOnce(ok("A", { chatToken: "ct-1" })).mockResolvedValueOnce(ok("B"));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    expect(result.current.needsCheck).toBe(true);
    await act(() => result.current.ask("one"));
    expect(bodyOf(0).turnstileToken).toBe("ts-1");
    expect(bodyOf(0).chatToken).toBeUndefined();
    expect(result.current.needsCheck).toBe(false);
    await act(() => result.current.ask("two"));
    expect(bodyOf(1).chatToken).toBe("ct-1");
    expect(bodyOf(1).turnstileToken).toBeUndefined();
    expect(result.current.turns.map((t) => t.answer)).toEqual(["A", "B"]);
  });

  it("history sent is the last 12 messages, errored turns skipped", async () => {
    const turns = Array.from({ length: 8 }, (_, i) => ({
      id: `t${i}`,
      question: `q${i}`,
      answer: `a${i}`,
    }));
    turns.splice(2, 0, {
      id: "bad",
      question: "failed",
      error: { kind: "down", message: "x" },
    } as never);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ turns, chatToken: "ct" }));
    fetchMock.mockResolvedValueOnce(ok());
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("new"));
    const messages = bodyOf(0).messages;
    expect(messages.length).toBeLessThanOrEqual(12);
    expect(messages[0].role).toBe("user");
    expect(messages.at(-1)).toEqual({ role: "user", content: "new" });
    expect(messages.some((m: { content: string }) => m.content === "failed")).toBe(false);
    expect(messages[0]).toEqual({ role: "user", content: "q3" });
  });

  it("thinking is true while waiting and a second ask is ignored", async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    let first!: Promise<void>;
    act(() => {
      first = result.current.ask("one");
    });
    expect(result.current.thinking).toBe(true);
    await act(() => result.current.ask("two"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve(ok());
      await first;
    });
    expect(result.current.thinking).toBe(false);
  });

  it("403 verify gives kind verify and resets turnstile", async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { error: "no", code: "verify" }));
    const ts = makeTurnstile();
    const { result } = renderHook(() => useChat(ts));
    await act(() => result.current.ask("hi"));
    expect(result.current.turns[0].error).toEqual({
      kind: "verify",
      message: "Please complete the spam check, then ask again.",
    });
    expect(ts.reset).toHaveBeenCalled();
  });

  it("429 busy gives busy", async () => {
    fetchMock.mockResolvedValueOnce(reply(429, { error: "x", code: "busy" }));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("hi"));
    expect(result.current.turns[0].error).toEqual({
      kind: "busy",
      message: "Too many questions. Wait a moment, then ask again.",
    });
  });

  it("429 daily uses the server message and keeps a returned chatToken", async () => {
    fetchMock
      .mockResolvedValueOnce(
        reply(429, { error: "Come back tomorrow.", code: "daily", chatToken: "ct-9" }),
      )
      .mockResolvedValueOnce(ok());
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("hi"));
    expect(result.current.turns[0].error).toEqual({
      kind: "daily",
      message: "Come back tomorrow.",
    });
    await act(() => result.current.ask("again"));
    expect(bodyOf(1).chatToken).toBe("ct-9");
  });

  it.each([502, 503, 504])("%i gives down", async (status) => {
    fetchMock.mockResolvedValueOnce(reply(status, { error: "x" }));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("hi"));
    expect(result.current.turns[0].error).toEqual({
      kind: "down",
      message: "The assistant isn't available right now.",
    });
  });

  it("network error gives down", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("hi"));
    expect(result.current.turns[0].error?.kind).toBe("down");
  });

  it("a request over 25 s is aborted and gives down", async () => {
    fetchMock.mockImplementationOnce(
      (_url: string, init: FetchInit) =>
        new Promise((_res, rej) => {
          init.signal?.addEventListener("abort", () => rej(new Error("aborted")));
        }),
    );
    const { result } = renderHook(() => useChat(makeTurnstile()));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("hi");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25_000);
      await p;
    });
    expect(result.current.turns[0].error?.kind).toBe("down");
    expect(result.current.thinking).toBe(false);
  });

  it("waits up to 5 s for the spam check token, then fails with verify", async () => {
    const ts = makeTurnstile(null);
    const { result } = renderHook(() => useChat(ts));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("hi");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_100);
      await p;
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.turns[0].error?.kind).toBe("verify");
  });

  it("uses a token that arrives during the wait", async () => {
    fetchMock.mockResolvedValueOnce(ok());
    let ts = makeTurnstile(null);
    const { result, rerender } = renderHook(() => useChat(ts));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("hi");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    ts = makeTurnstile("late");
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
      await p;
    });
    expect(bodyOf(0).turnstileToken).toBe("late");
  });

  it("a retry after a failure never resends the spent Turnstile token: it resets and sends the new one", async () => {
    fetchMock.mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(ok("Yes"));
    let ts = makeTurnstile("ts-1");
    const { result, rerender } = renderHook(() => useChat(ts));
    await act(() => result.current.ask("are you free?"));
    expect(bodyOf(0).turnstileToken).toBe("ts-1");
    expect(result.current.turns[0].error?.kind).toBe("down");
    expect(result.current.needsCheck).toBe(true);

    // The widget still reports the old token until Cloudflare issues a new one.
    const spent = ts;
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("are you free?");
    });
    expect(spent.reset).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1); // still waiting, the spent token wasn't sent
    ts = makeTurnstile("ts-2");
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      await p;
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(1).turnstileToken).toBe("ts-2");
    expect(result.current.turns[1].answer).toBe("Yes");
  });

  it("a retry with no fresh Turnstile token within 5 s fails with verify instead of resending the old one", async () => {
    fetchMock.mockResolvedValueOnce(reply(503, {}));
    const ts = makeTurnstile("ts-1");
    const { result } = renderHook(() => useChat(ts));
    await act(() => result.current.ask("hi"));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("hi");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_100);
      await p;
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.turns[1].error?.kind).toBe("verify");
  });

  it("accepts the same token value when the widget clears and issues it again (Cloudflare's test key)", async () => {
    fetchMock.mockResolvedValueOnce(reply(503, {})).mockResolvedValueOnce(ok("Yes"));
    let ts = makeTurnstile("DUMMY");
    const { result, rerender } = renderHook(() => useChat(ts));
    await act(() => result.current.ask("hi"));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("hi");
    });
    ts = makeTurnstile(null); // reset() cleared it
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    ts = makeTurnstile("DUMMY"); // the widget solved again; the test key repeats its token
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      await p;
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(1).turnstileToken).toBe("DUMMY");
  });

  it("persists turns and chatToken in sessionStorage and reloads on mount", async () => {
    fetchMock.mockResolvedValueOnce(ok("A", { chatToken: "ct-1" }));
    const first = renderHook(() => useChat(makeTurnstile()));
    await act(() => first.result.current.ask("one"));
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) as string);
    expect(stored.chatToken).toBe("ct-1");
    expect(stored.turns[0].question).toBe("one");
    first.unmount();
    const second = renderHook(() => useChat(makeTurnstile()));
    expect(second.result.current.turns[0].answer).toBe("A");
    expect(second.result.current.needsCheck).toBe(false);
  });

  it.each(["not json", JSON.stringify({ turns: "nope" }), JSON.stringify({ turns: [{ id: 1 }] })])(
    "bad storage %s is ignored",
    (raw) => {
      sessionStorage.setItem(STORAGE_KEY, raw);
      const { result } = renderHook(() => useChat(makeTurnstile()));
      expect(result.current.turns).toEqual([]);
      expect(result.current.needsCheck).toBe(true);
    },
  );

  it("clear empties turns and keeps the chat token in storage", async () => {
    fetchMock.mockResolvedValueOnce(ok("A", { chatToken: "ct-1" }));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("one"));
    act(() => result.current.clear());
    expect(result.current.turns).toEqual([]);
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) as string);
    expect(stored.turns).toEqual([]);
    expect(stored.chatToken).toBe("ct-1");
  });

  it("clear while a request is pending drops the late reply", async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("one");
    });
    act(() => result.current.clear());
    expect(result.current.thinking).toBe(false);
    expect(result.current.pending).toBeNull();
    await act(async () => {
      resolve(ok("late", { chatToken: "ct-late" }));
      await p;
    });
    expect(result.current.turns).toEqual([]);
    expect(result.current.thinking).toBe(false);
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{"turns":[]}');
    expect(stored.turns).toEqual([]);
  });

  it("pending holds the question while thinking, null after success and after an error", async () => {
    let resolve!: (r: Response) => void;
    fetchMock
      .mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)))
      .mockResolvedValueOnce(reply(503, {}));
    const { result } = renderHook(() => useChat(makeTurnstile()));
    expect(result.current.pending).toBeNull();
    let p!: Promise<void>;
    act(() => {
      p = result.current.ask("  one  ");
    });
    expect(result.current.pending).toBe("one");
    await act(async () => {
      resolve(ok("A", { chatToken: "ct" }));
      await p;
    });
    expect(result.current.pending).toBeNull();
    await act(() => result.current.ask("two"));
    expect(result.current.turns[1].error?.kind).toBe("down");
    expect(result.current.pending).toBeNull();
  });

  it("empty or whitespace question does nothing", async () => {
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("   "));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.turns).toEqual([]);
  });

  it("cuts the question to 1000 chars", async () => {
    fetchMock.mockResolvedValueOnce(ok());
    const { result } = renderHook(() => useChat(makeTurnstile()));
    await act(() => result.current.ask("x".repeat(1500)));
    expect(bodyOf(0).messages.at(-1).content).toHaveLength(1000);
    expect(result.current.turns[0].question).toHaveLength(1000);
  });

  describe("an expired chat token", () => {
    const T0 = Date.parse("2026-12-12T10:00:00Z");
    // The server's format: `<expiry ms>.<nonce>.<signature>`.
    const tokenExpiring = (ms: number) => `${ms}.nonce.sig`;

    it("restored from storage counts as absent: the spam check shows and the first ask sends Turnstile", async () => {
      vi.setSystemTime(T0);
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ turns: [], chatToken: tokenExpiring(T0 - 1) }),
      );
      fetchMock.mockResolvedValueOnce(ok());
      const { result } = renderHook(() => useChat(makeTurnstile()));
      expect(result.current.needsCheck).toBe(true);
      await act(() => result.current.ask("hi"));
      expect(bodyOf(0).chatToken).toBeUndefined();
      expect(bodyOf(0).turnstileToken).toBe("ts-1");
    });

    it("a still-valid stored token is used", async () => {
      vi.setSystemTime(T0);
      const token = tokenExpiring(T0 + 60_000);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ turns: [], chatToken: token }));
      fetchMock.mockResolvedValueOnce(ok());
      const { result } = renderHook(() => useChat(makeTurnstile()));
      expect(result.current.needsCheck).toBe(false);
      await act(() => result.current.ask("hi"));
      expect(bodyOf(0).chatToken).toBe(token);
    });

    it("expiring while the page sits brings the spam check back, and the next ask sends Turnstile", async () => {
      vi.setSystemTime(T0);
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ turns: [], chatToken: tokenExpiring(T0 + 60_000) }),
      );
      fetchMock.mockResolvedValueOnce(ok());
      const { result } = renderHook(() => useChat(makeTurnstile()));
      expect(result.current.needsCheck).toBe(false);
      act(() => {
        vi.advanceTimersByTime(60_001);
      });
      expect(result.current.needsCheck).toBe(true);
      await act(() => result.current.ask("hi"));
      expect(bodyOf(0).chatToken).toBeUndefined();
      expect(bodyOf(0).turnstileToken).toBe("ts-1");
    });

    it("is never sent even if the expiry timer hasn't fired yet (checked before each ask)", async () => {
      vi.setSystemTime(T0);
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ turns: [], chatToken: tokenExpiring(T0 + 60_000) }),
      );
      fetchMock.mockResolvedValueOnce(ok());
      const { result } = renderHook(() => useChat(makeTurnstile()));
      // The clock jumps (a laptop waking from sleep) without timers running.
      vi.setSystemTime(T0 + 120_000);
      await act(() => result.current.ask("hi"));
      expect(bodyOf(0).chatToken).toBeUndefined();
      expect(bodyOf(0).turnstileToken).toBe("ts-1");
    });
  });
});
