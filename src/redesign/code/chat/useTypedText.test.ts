import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTypedText } from "./useTypedText";

const TEXT = "Illona is a software engineer in Accra.\n\nShe builds web apps.";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTypedText", () => {
  it("reveals all text by totalMs", () => {
    const { result } = renderHook(() => useTypedText(TEXT, true, 1200));
    expect(result.current.done).toBe(false);
    expect(result.current.shown.length).toBeLessThan(TEXT.length);

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(result.current.shown.length).toBeGreaterThan(0);
    expect(result.current.shown.length).toBeLessThan(TEXT.length);
    expect(TEXT.startsWith(result.current.shown)).toBe(true);

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(result.current.shown).toBe(TEXT);
    expect(result.current.done).toBe(true);
  });

  it("returns full text at once when disabled", () => {
    const { result } = renderHook(() => useTypedText(TEXT, false));
    expect(result.current.shown).toBe(TEXT);
    expect(result.current.done).toBe(true);
  });

  it("starts again when the text changes", () => {
    const { result, rerender } = renderHook(({ text }) => useTypedText(text, true, 1200), {
      initialProps: { text: "first answer" },
    });
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(result.current.done).toBe(true);
    rerender({ text: "a second, longer answer" });
    expect(result.current.done).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(result.current.shown).toBe("a second, longer answer");
  });
});
