import { describe, it, expect } from "vitest";
import {
  change,
  countryLabel,
  eventLabel,
  formatDuration,
  formatPercent,
  pageLabel,
  channelLabel,
} from "./trafficView";

describe("trafficView", () => {
  it("says how a number moved against the period before", () => {
    expect(change(120, 100, 30)?.text).toBe("Up 20% on the 30 days before");
    expect(change(80, 100, 7)).toMatchObject({
      dir: "down",
      good: false,
      text: "Down 20% on the 7 days before",
    });
    expect(change(5, 0, 7)?.text).toBe("New: none on the 7 days before");
    expect(change(0, 0, 7)?.text).toBe("None on the 7 days before either");
    expect(change(10, null, 7)).toBeNull();
  });

  it("counts a falling bounce rate as good, in percentage points", () => {
    expect(change(0.4, 0.5, 30, { lowerIsBetter: true, points: true })).toMatchObject({
      dir: "down",
      good: true,
      text: "Down 10 points on the 30 days before",
    });
  });

  it("formats time, rates and names", () => {
    expect(formatDuration(76000)).toBe("1m 16s");
    expect(formatDuration(45000)).toBe("45s");
    expect(formatDuration(120000)).toBe("2m");
    expect(formatDuration(null)).toBe("—");
    expect(formatPercent(0.456)).toBe("46%");
    expect(pageLabel("/")).toBe("Home");
    expect(channelLabel("referral")).toBe("Other sites");
    expect(countryLabel("GH")).toBe("Ghana");
    expect(countryLabel("(unknown)")).toBe("Unknown");
    expect(eventLabel("form_submit:booking")).toBe("Booked a call");
    expect(eventLabel("cta_click:hire-me")).toBe("Clicked “hire me”");
    expect(eventLabel("resume_download")).toBe("Downloaded your CV");
    expect(eventLabel("link_tap:instagram")).toBe("Links page tap: instagram");
  });
});
