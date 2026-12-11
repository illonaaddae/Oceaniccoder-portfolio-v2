import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { nextShown, parseShown, useShowMore } from "./ShowMore";

describe("nextShown", () => {
  it("adds one step", () => {
    expect(nextShown(6, 30, 6)).toBe(12);
  });
  it("stops at the total", () => {
    expect(nextShown(24, 26, 6)).toBe(26);
    expect(nextShown(6, 6, 6)).toBe(6);
  });
});

describe("parseShown", () => {
  it("falls back to one step when missing", () => {
    expect(parseShown(null, 6)).toBe(6);
    expect(parseShown("", 6)).toBe(6);
  });
  it("reads whole steps and rounds others up", () => {
    expect(parseShown("12", 6)).toBe(12);
    expect(parseShown("20", 6)).toBe(24);
  });
  it("ignores odd values and caps huge ones", () => {
    for (const raw of ["abc", "-12", "3", "1.5"]) expect(parseShown(raw, 6)).toBe(6);
    expect(parseShown("99999999", 6)).toBe(600);
  });
});

const items = (n: number) => Array.from({ length: n }, (_, i) => i);
const wrapper =
  (entry: string) =>
  ({ children }: { children: ReactNode }) =>
    createElement(MemoryRouter, { initialEntries: [entry] }, children);
const useList = () => ({ list: useShowMore(items(20), 6, "show"), loc: useLocation() });

describe("useShowMore with the count in the address", () => {
  it("starts from the address", () => {
    const { result } = renderHook(useList, { wrapper: wrapper("/p?show=12") });
    expect(result.current.list.visible).toHaveLength(12);
    expect(result.current.list.hasMore).toBe(true);
  });

  it("writes the new count to the address and keeps other params", () => {
    const { result } = renderHook(useList, { wrapper: wrapper("/p?sample") });
    act(() => result.current.list.more());
    expect(result.current.list.visible).toHaveLength(12);
    expect(result.current.loc.search).toBe("?sample=&show=12");
    expect(result.current.list.focusIndex).toBe(6);
  });

  it("never shows more than there are", () => {
    const { result } = renderHook(useList, { wrapper: wrapper("/p?show=600") });
    expect(result.current.list.visible).toHaveLength(20);
    expect(result.current.list.hasMore).toBe(false);
  });
});
