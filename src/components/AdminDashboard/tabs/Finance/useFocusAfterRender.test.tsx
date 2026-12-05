import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useFocusAfterRender } from "./ui";

// A render that lands before the target exists (another state update, say)
// must not use up the request.
function Harness() {
  const focusLater = useFocusAfterRender();
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => focusLater(() => document.getElementById("target"))}>
        ask
      </button>
      <button type="button" onClick={() => setTick(tick + 1)}>
        other
      </button>
      <button type="button" onClick={() => setShown(true)}>
        show
      </button>
      <input aria-label="elsewhere" />
      {shown && <input id="target" aria-label="target" />}
    </div>
  );
}

describe("useFocusAfterRender", () => {
  it("keeps the request through a render that comes before its target", () => {
    render(<Harness />);
    act(() => screen.getByRole("button", { name: "ask" }).click());
    act(() => screen.getByRole("button", { name: "other" }).click());
    act(() => screen.getByRole("button", { name: "show" }).click());
    expect(screen.getByLabelText("target")).toHaveFocus();
  });

  it("gives up after a few renders, so a late target doesn't steal focus", () => {
    render(<Harness />);
    act(() => screen.getByRole("button", { name: "ask" }).click());
    for (let i = 0; i < 5; i += 1) act(() => screen.getByRole("button", { name: "other" }).click());
    act(() => screen.getByRole("button", { name: "show" }).click());
    expect(screen.getByLabelText("target")).not.toHaveFocus();
  });

  it("leaves focus alone when the owner moved it while the request waited", () => {
    render(<Harness />);
    act(() => screen.getByRole("button", { name: "ask" }).click());
    act(() => screen.getByRole("button", { name: "other" }).click());
    act(() => screen.getByLabelText("elsewhere").focus());
    act(() => screen.getByRole("button", { name: "show" }).click());
    expect(screen.getByLabelText("elsewhere")).toHaveFocus();
  });
});
