import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRdTheme } from "./shared";

/** The visitor's device asks for dark. */
function deviceDark() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("useRdTheme", () => {
  it("starts in light even when the device is set to dark", () => {
    deviceDark();
    expect(renderHook(() => useRdTheme()).result.current.resolved).toBe("light");
  });

  it("treats a 'system' choice saved by the old switch as light", () => {
    deviceDark();
    localStorage.setItem("oc-rd-theme", "system");
    expect(renderHook(() => useRdTheme()).result.current.resolved).toBe("light");
  });

  it("keeps the visitor's own choice of dark", () => {
    const { result } = renderHook(() => useRdTheme());
    act(() => result.current.choose("dark"));
    expect(result.current.resolved).toBe("dark");
    expect(renderHook(() => useRdTheme()).result.current.resolved).toBe("dark");
  });
});
