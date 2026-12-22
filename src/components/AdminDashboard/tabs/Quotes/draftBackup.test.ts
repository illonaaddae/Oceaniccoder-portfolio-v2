import { beforeEach, describe, expect, it } from "vitest";
import { quoteToDraft } from "@/utils/quoteMath";
import { backupKey, clearBackup, readBackup, writeBackup } from "./draftBackup";

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => localStorage.clear());

describe("draftBackup", () => {
  it("keeps one slot per quote and one for a quote not saved yet", () => {
    expect(backupKey("q1")).not.toBe(backupKey("q2"));
    expect(backupKey()).toBe(backupKey(undefined));
    expect(backupKey()).not.toBe(backupKey("q1"));
  });

  it("reads back what was written, and nothing once cleared", () => {
    const draft = { ...quoteToDraft(null), clientName: "Mathias Hemans" };
    expect(writeBackup(backupKey("q1"), { draft, savedId: "q1", at: 1000 })).toBe(true);
    expect(readBackup(backupKey("q1"), 2000)).toEqual({ draft, savedId: "q1", at: 1000 });
    clearBackup(backupKey("q1"));
    expect(readBackup(backupKey("q1"), 2000)).toBeNull();
  });

  it("drops a copy older than 30 days", () => {
    writeBackup(backupKey(), { draft: quoteToDraft(null), at: 0 });
    expect(readBackup(backupKey(), 31 * DAY)).toBeNull();
    expect(localStorage.getItem(backupKey())).toBeNull();
  });

  it("drops anything that isn't a saved draft", () => {
    localStorage.setItem(backupKey(), "{not json");
    expect(readBackup(backupKey())).toBeNull();
    localStorage.setItem(backupKey(), JSON.stringify({ at: Date.now(), draft: { items: "x" } }));
    expect(readBackup(backupKey())).toBeNull();
    expect(localStorage.getItem(backupKey())).toBeNull();
  });
});
