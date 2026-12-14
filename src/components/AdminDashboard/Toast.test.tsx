import { describe, it, expect, vi, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastContainer } from "./Toast";

afterEach(() => vi.useRealTimers());

const toast = { id: "t1", type: "success" as const, message: "Marked reviewed." };

describe("ToastContainer", () => {
  it("speaks through a status region outside the page, kept live under drawers", () => {
    render(<ToastContainer toasts={[toast]} onRemove={vi.fn()} theme="light" />);
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Marked reviewed.");
    expect(region.querySelector("button")).toBeNull();
    expect(region.closest("[data-live-root]")?.parentElement).toBe(document.body);
  });

  it("goes after five seconds, but not while the pointer is on it", () => {
    vi.useFakeTimers();
    const onRemove = vi.fn();
    render(<ToastContainer toasts={[toast]} onRemove={onRemove} theme="dark" />);
    fireEvent.mouseEnter(document.querySelector(".tt")!);
    act(() => vi.advanceTimersByTime(8000));
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.mouseLeave(document.querySelector(".tt")!);
    act(() => vi.advanceTimersByTime(4000));
    expect(onRemove).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1000));
    expect(onRemove).toHaveBeenCalledWith("t1");
  });

  it("keeps an error until it's dismissed", () => {
    vi.useFakeTimers();
    const onRemove = vi.fn();
    render(
      <ToastContainer
        toasts={[{ id: "e1", type: "error", message: "Couldn't save." }]}
        onRemove={onRemove}
        theme="light"
      />,
    );
    act(() => vi.advanceTimersByTime(60000));
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("can be dismissed by hand", () => {
    const onRemove = vi.fn();
    render(<ToastContainer toasts={[toast]} onRemove={onRemove} theme="light" />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(onRemove).toHaveBeenCalledWith("t1");
  });
});
