import { describe, expect, it } from "vitest";
import { sendErrorDetail } from "./sendError";

describe("sendErrorDetail", () => {
  it("keeps a message the server wrote for visitors", () => {
    expect(sendErrorDetail(new Error("Please complete the spam check and try again."))).toBe(
      "Please complete the spam check and try again.",
    );
  });

  it("hides the technical fallback for a failed request", () => {
    expect(sendErrorDetail(new Error("POST /api/submit/project_inquiries failed (404)"))).toBe("");
    expect(sendErrorDetail(new Error("POST /api/submit/messages failed (502)"))).toBe("");
  });

  // fetch rejects with a TypeError ("Failed to fetch", "Load failed") when offline.
  it("words a dropped connection plainly", () => {
    expect(sendErrorDetail(new TypeError("Failed to fetch"))).toBe(
      "Your connection dropped. Check it and try again.",
    );
  });

  it("adds nothing for errors without a message", () => {
    expect(sendErrorDetail(new Error(""))).toBe("");
    expect(sendErrorDetail("boom")).toBe("");
    expect(sendErrorDetail(undefined)).toBe("");
  });
});
