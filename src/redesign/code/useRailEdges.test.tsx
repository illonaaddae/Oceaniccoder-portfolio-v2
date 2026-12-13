import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { useRailEdges } from "./useRailEdges";

function Rail() {
  const ref = useRef<HTMLDivElement>(null);
  useRailEdges(ref);
  return <div ref={ref} data-testid="rail" />;
}

/* jsdom has no layout, so give the rail a size: 300px shown of 900px. */
function sized(el: HTMLElement, scrollLeft: number) {
  Object.defineProperty(el, "clientWidth", { configurable: true, value: 300 });
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: 900 });
  el.scrollLeft = scrollLeft;
  fireEvent.scroll(el);
}

describe("useRailEdges", () => {
  it("marks the ends that have more to scroll", () => {
    const { getByTestId } = render(<Rail />);
    const rail = getByTestId("rail");

    sized(rail, 0);
    expect(rail.dataset.edges).toBe("end");
    sized(rail, 300);
    expect(rail.dataset.edges).toBe("both");
    sized(rail, 600);
    expect(rail.dataset.edges).toBe("start");
  });

  it("marks none when everything fits", () => {
    const { getByTestId } = render(<Rail />);
    const rail = getByTestId("rail");
    Object.defineProperty(rail, "clientWidth", { configurable: true, value: 900 });
    Object.defineProperty(rail, "scrollWidth", { configurable: true, value: 900 });
    fireEvent.scroll(rail);
    expect(rail.dataset.edges).toBe("none");
  });
});
