import { render, act } from "@testing-library/react";
import { MemoryRouter, useNavigate, useSearchParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RouteChangeHandler from "./RouteChangeHandler";

let navigate: ReturnType<typeof useNavigate>;
let setParams: ReturnType<typeof useSearchParams>[1];

function Controls() {
  navigate = useNavigate();
  [, setParams] = useSearchParams();
  return null;
}

describe("RouteChangeHandler", () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    scrollTo.mockClear();
    vi.stubGlobal("scrollTo", scrollTo);
    render(
      <MemoryRouter initialEntries={["/blog"]}>
        <RouteChangeHandler />
        <Controls />
      </MemoryRouter>,
    );
    scrollTo.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("scrolls to the top when the page changes", () => {
    act(() => navigate("/services"));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "auto" });
  });

  it("keeps the scroll position when only the query string changes, such as a blog filter", () => {
    act(() => setParams({ category: "Personal" }));
    act(() => setParams({ category: "Personal", q: "react" }));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
