import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewQuoteDrawer from "./NewQuoteDrawer";
import { backupKey } from "./draftBackup";

const stored = () => JSON.parse(localStorage.getItem(backupKey()) ?? "null");

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

async function typeAndWaitForCopy() {
  render(<NewQuoteDrawer theme="dark" onClose={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.type(screen.getByLabelText(/client name/i), "Kofi");
  await waitFor(() => expect(stored()?.draft.clientName).toBe("Kofi"));
}

describe("NewQuoteDrawer unsaved copy", () => {
  it("forgets the copy when you confirm discarding on close", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await typeAndWaitForCopy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(localStorage.getItem(backupKey())).toBeNull();
  });

  it("keeps the copy when you choose to keep editing", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await typeAndWaitForCopy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(stored()?.draft.clientName).toBe("Kofi");
  });
});
