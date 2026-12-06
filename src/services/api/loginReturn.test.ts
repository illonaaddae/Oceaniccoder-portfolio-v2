import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { rememberLoginReturn, takeLoginReturn } from "./session";

describe("where to go after signing in", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.useRealTimers());

  it("gives back the page noted before signing in, once", () => {
    rememberLoginReturn("/admin/dashboard");
    expect(takeLoginReturn()).toBe("/admin/dashboard");
    expect(takeLoginReturn()).toBeNull();
  });

  it("forgets a note older than 15 minutes", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T10:00:00Z") });
    rememberLoginReturn("/admin/dashboard");
    vi.setSystemTime(new Date("2027-01-01T10:16:00Z"));
    expect(takeLoginReturn()).toBeNull();
  });

  it("only returns to a page on this site", () => {
    sessionStorage.setItem(
      "oc:login-return",
      JSON.stringify({ to: "https://evil.example/admin", at: Date.now() }),
    );
    expect(takeLoginReturn()).toBeNull();
    sessionStorage.setItem(
      "oc:login-return",
      JSON.stringify({ to: "//evil.example", at: Date.now() }),
    );
    expect(takeLoginReturn()).toBeNull();
  });

  it("returns nothing when nothing was noted or the note is broken", () => {
    expect(takeLoginReturn()).toBeNull();
    sessionStorage.setItem("oc:login-return", "{not json");
    expect(takeLoginReturn()).toBeNull();
  });
});
