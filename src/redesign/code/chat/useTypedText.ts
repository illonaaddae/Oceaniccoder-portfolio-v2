import { useEffect, useState } from "react";

const TICK_MS = 30;

/**
 * Reveals `text` a few characters at a time so the whole of it shows in about
 * `totalMs`, whatever its length. With `enabled` false (reduced motion, or an
 * answer that was already on screen) the full text comes back at once.
 */
export function useTypedText(
  text: string,
  enabled: boolean,
  totalMs = 1200,
): { shown: string; done: boolean } {
  const steps = Math.max(1, Math.round(totalMs / TICK_MS));
  const [state, setState] = useState({ text, step: 0 });

  // A new text starts again from nothing (set during render, not in an effect).
  if (state.text !== text) setState({ text, step: 0 });
  const step = state.text === text ? state.step : 0;
  const running = enabled && step < steps;

  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      setState((s) => (s.text === text ? { text, step: Math.min(steps, s.step + 1) } : s));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [running, text, steps]);

  if (!enabled || step >= steps) return { shown: text, done: true };
  return { shown: text.slice(0, Math.ceil((text.length * step) / steps)), done: false };
}
