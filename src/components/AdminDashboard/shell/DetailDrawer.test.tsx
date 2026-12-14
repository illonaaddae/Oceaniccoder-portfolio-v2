import { describe, it, expect } from "vitest";
import { useEffect, useRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DetailDrawer } from "./DetailDrawer";

/** A field that takes focus as it mounts, as the dashboard's forms do. */
function AutoField() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return <input ref={ref} aria-label="Amount" />;
}

function One({ autofocus = false }: { autofocus?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <main id="dash-main" tabIndex={-1}>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
      </main>
      <DetailDrawer open={open} onClose={() => setOpen(false)} theme="light" title="Pot">
        {autofocus ? <AutoField /> : <p>Figures</p>}
      </DetailDrawer>
    </>
  );
}

/** Drawer A hands over to drawer B in one go, as a pot's Add money does. */
function Handover() {
  const [which, setWhich] = useState<"a" | "b" | null>(null);
  return (
    <>
      <main id="dash-main" tabIndex={-1}>
        <button type="button" onClick={() => setWhich("a")}>
          Open pot
        </button>
      </main>
      <DetailDrawer open={which === "a"} onClose={() => setWhich(null)} theme="light" title="Pot">
        <button type="button" onClick={() => setWhich("b")}>
          Add money
        </button>
      </DetailDrawer>
      <DetailDrawer open={which === "b"} onClose={() => setWhich(null)} theme="light" title="Money">
        <AutoField />
      </DetailDrawer>
    </>
  );
}

describe("DetailDrawer focus", () => {
  it("focuses the panel when nothing inside takes focus, and gives it back on close", async () => {
    render(<One />);
    const opener = screen.getByRole("button", { name: "Open" });
    await userEvent.click(opener);
    expect(screen.getByRole("dialog", { name: "Pot" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(opener).toHaveFocus();
  });

  it("leaves focus on a field that took it as the drawer opened, and still returns it", async () => {
    render(<One autofocus />);
    const opener = screen.getByRole("button", { name: "Open" });
    await userEvent.click(opener);
    expect(screen.getByRole("textbox", { name: "Amount" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("returns focus to the first opener when one drawer hands over to another", async () => {
    render(<Handover />);
    const opener = screen.getByRole("button", { name: "Open pot" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Add money" }));
    expect(screen.getByRole("dialog", { name: "Money" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Pot" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(opener).toHaveFocus();
  });

  it("falls back to the main region when it opened with nothing focused", async () => {
    render(<One />);
    // A mouse click that focused nothing, as Safari does with buttons.
    (document.activeElement as HTMLElement | null)?.blur();
    screen
      .getByRole("button", { name: "Open" })
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(await screen.findByRole("dialog", { name: "Pot" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(document.getElementById("dash-main")).toHaveFocus();
  });
});
