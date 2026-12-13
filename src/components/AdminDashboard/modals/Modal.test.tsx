import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

afterEach(cleanup);

const open = (props: Partial<React.ComponentProps<typeof Modal>> = {}) =>
  render(
    <Modal isOpen onClose={() => {}} title="Edit project" theme="light" {...props}>
      <p>body</p>
    </Modal>,
  );

describe("admin Modal", () => {
  it("opens as a side drawer titled by its heading", () => {
    open();

    const dialog = screen.getByRole("dialog", { name: "Edit project" });
    expect(dialog).toHaveClass("dd-panel");
    expect(screen.getByRole("heading", { name: "Edit project" })).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("uses the wide drawer for large forms only", () => {
    open({ size: "lg" });
    expect(screen.getByRole("dialog")).toHaveAttribute("data-size", "wide");
    cleanup();

    open({ size: "sm" });
    expect(screen.getByRole("dialog")).not.toHaveAttribute("data-size");
  });

  it("closes on Escape and on its Close button", () => {
    const onClose = vi.fn();
    open({ onClose });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("renders nothing when closed", () => {
    render(
      <Modal isOpen={false} onClose={() => {}} title="Hidden" theme="light">
        <p>body</p>
      </Modal>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
