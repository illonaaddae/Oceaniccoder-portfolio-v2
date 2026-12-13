import { useCallback, useEffect, useRef, useState } from "react";
import type { Turnstile } from "@/hooks/useTurnstile";
import { apiUrl } from "@/utils/apiUrl";

export interface ChatSource {
  id: string;
  kind: "case study" | "page";
  label: string;
  path: string;
}

export type ChatErrorKind = "verify" | "busy" | "daily" | "down";

export interface ChatTurn {
  id: string;
  question: string;
  answer?: string;
  sources?: ChatSource[];
  error?: { kind: ChatErrorKind; message: string };
}

export const STORAGE_KEY = "oc-chat-v1";

const MAX_QUESTION = 1000;
const MAX_HISTORY = 12;
const REQUEST_TIMEOUT_MS = 25_000;
const TOKEN_WAIT_MS = 5_000;
const TOKEN_POLL_MS = 100;

const MESSAGES: Record<Exclude<ChatErrorKind, "daily">, string> = {
  verify: "Please complete the spam check, then ask again.",
  busy: "Too many questions. Wait a moment, then ask again.",
  down: "The assistant isn't available right now.",
};

interface Stored {
  turns: ChatTurn[];
  chatToken: string | null;
}

function isTurn(value: unknown): value is ChatTurn {
  if (!value || typeof value !== "object") return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.id === "string" &&
    typeof t.question === "string" &&
    (t.answer === undefined || typeof t.answer === "string") &&
    (t.sources === undefined || Array.isArray(t.sources)) &&
    (t.error === undefined ||
      (!!t.error && typeof (t.error as Record<string, unknown>).message === "string"))
  );
}

/** A chat token starts with its expiry in ms (`<exp>.<nonce>.<sig>`). */
function expiryOf(token: string): number {
  return Number(token.split(".")[0]);
}

/** Past its expiry the server refuses it, so it counts as no token at all. */
function expired(token: string | null, now = Date.now()): boolean {
  return !!token && expiryOf(token) <= now;
}

function load(): Stored {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { turns: [], chatToken: null };
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || !Array.isArray(data.turns) || !data.turns.every(isTurn)) {
      return { turns: [], chatToken: null };
    }
    const chatToken =
      typeof data.chatToken === "string" && data.chatToken && !expired(data.chatToken)
        ? data.chatToken
        : null;
    return { turns: data.turns as ChatTurn[], chatToken };
  } catch {
    return { turns: [], chatToken: null };
  }
}

function save(stored: Stored) {
  try {
    if (stored.turns.length === 0 && !stored.chatToken) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Storage full or blocked: the chat still works for this page view.
  }
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `t-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useChat(turnstile: Turnstile) {
  const [initial] = useState(load);
  const [turns, setTurns] = useState<ChatTurn[]>(initial.turns);
  const [chatToken, setChatToken] = useState<string | null>(initial.chatToken);
  const [thinking, setThinking] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  // Latest values for async code, which would otherwise read stale closures.
  const turnsRef = useRef(turns);
  const chatTokenRef = useRef(chatToken);
  const turnstileRef = useRef(turnstile);
  const busyRef = useRef(false);
  // Turnstile tokens are single-use: the last one sent is never sent again,
  // unless the widget has cleared and issued it anew (Cloudflare's test key
  // repeats one dummy value).
  const spentTokenRef = useRef<string | null>(null);
  const clearedSinceSpentRef = useRef(false);
  // clear() bumps the generation and aborts the request, so a late reply is dropped.
  const generationRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  turnsRef.current = turns;
  chatTokenRef.current = chatToken;
  turnstileRef.current = turnstile;

  useEffect(() => {
    save({ turns, chatToken });
  }, [turns, chatToken]);

  useEffect(() => {
    if (!turnstile.token) clearedSinceSpentRef.current = true;
  }, [turnstile.token]);

  // When the chat token runs out, drop it so the spam check shows again
  // before the next question rather than after it fails.
  useEffect(() => {
    if (!chatToken) return undefined;
    const ms = expiryOf(chatToken) - Date.now();
    if (!Number.isFinite(ms)) return undefined;
    // setTimeout overflows past 2^31 - 1 ms and would fire at once.
    const timer = setTimeout(() => setChatToken(null), Math.min(Math.max(0, ms), 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [chatToken]);

  const ask = useCallback(async (raw: string) => {
    const question = raw.trim().slice(0, MAX_QUESTION);
    if (!question || busyRef.current) return;
    busyRef.current = true;
    setThinking(true);
    setPending(question);
    const generation = generationRef.current;
    const stale = () => generation !== generationRef.current;

    const finish = (turn: Omit<ChatTurn, "id" | "question">) => {
      if (stale()) return;
      setTurns((prev) => [...prev, { id: newId(), question, ...turn }]);
    };
    const fail = (kind: ChatErrorKind, message = MESSAGES[kind as keyof typeof MESSAGES]) =>
      finish({ error: { kind, message } });

    try {
      const history = turnsRef.current
        .filter((t) => !t.error && t.answer !== undefined)
        .flatMap((t) => [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: t.answer as string },
        ]);
      const messages = [...history, { role: "user" as const, content: question }].slice(
        -MAX_HISTORY,
      );
      // Never open the history with an orphaned answer.
      if (messages[0].role === "assistant") messages.shift();

      const body: Record<string, unknown> = { messages };
      // The expiry timer may not have fired yet (a device waking from sleep).
      if (expired(chatTokenRef.current)) {
        chatTokenRef.current = null;
        setChatToken(null);
      }
      if (chatTokenRef.current) {
        body.chatToken = chatTokenRef.current;
      } else {
        // A token already sent (say the request then failed) is spent: ask the
        // widget for a new one. reset() only takes effect on a later render,
        // so the wait below skips the spent token rather than trusting null.
        const spent = spentTokenRef.current;
        const fresh = () => {
          const t = turnstileRef.current.token;
          return t && (t !== spent || clearedSinceSpentRef.current) ? t : null;
        };
        if (spent && turnstileRef.current.token === spent && !clearedSinceSpentRef.current) {
          turnstileRef.current.reset();
        }
        let waited = 0;
        while (!fresh() && waited < TOKEN_WAIT_MS) {
          await sleep(TOKEN_POLL_MS);
          waited += TOKEN_POLL_MS;
          if (stale()) return;
        }
        if (stale()) return;
        const token = fresh();
        if (!token) {
          fail("verify");
          return;
        }
        body.turnstileToken = token;
        spentTokenRef.current = token;
        clearedSinceSpentRef.current = false;
      }

      const controller = new AbortController();
      controllerRef.current = controller;
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let res: Response;
      let data: Record<string, unknown> = {};
      try {
        res = await fetch(apiUrl("/api/chat"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        data = ((await res.json().catch(() => ({}))) as Record<string, unknown>) ?? {};
      } catch {
        fail("down");
        return;
      } finally {
        clearTimeout(timer);
        if (controllerRef.current === controller) controllerRef.current = null;
      }
      if (stale()) return;

      if (typeof data.chatToken === "string" && data.chatToken) setChatToken(data.chatToken);

      if (res.ok && typeof data.reply === "string") {
        finish({
          answer: data.reply,
          sources: Array.isArray(data.sources) ? (data.sources as ChatSource[]) : [],
        });
        return;
      }

      const code = data.code;
      if (res.status === 403 && code === "verify") {
        // A rejected chat token is dead; the next ask needs a fresh spam check.
        setChatToken(null);
        chatTokenRef.current = null;
        turnstileRef.current.reset();
        fail("verify");
      } else if (res.status === 429 && code === "busy") {
        fail("busy");
      } else if (res.status === 429 && code === "daily") {
        fail("daily", typeof data.error === "string" ? data.error : MESSAGES.busy);
      } else {
        fail("down");
      }
    } finally {
      // After clear() the state is already reset and a newer ask may own it.
      if (!stale()) {
        busyRef.current = false;
        setThinking(false);
        setPending(null);
      }
    }
  }, []);

  const clear = useCallback(() => {
    generationRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    busyRef.current = false;
    setThinking(false);
    setPending(null);
    // Empty turns are saved by the effect; the chat token stays (it only proves the spam check).
    setTurns([]);
  }, []);

  return { turns, thinking, pending, needsCheck: chatToken === null, ask, clear };
}
