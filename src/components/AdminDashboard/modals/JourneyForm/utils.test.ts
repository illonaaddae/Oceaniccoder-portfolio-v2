import { describe, expect, it } from "vitest";
import { EMPTY_FORM, formatPeriod, parsePeriod, toForm, toSave } from "./utils";

describe("JourneyForm utils", () => {
  it("reads the periods already stored", () => {
    expect(parsePeriod("Nov 2025 - Oct 2026")).toEqual({
      startMonth: "11",
      startYear: "2025",
      endMonth: "10",
      endYear: "2026",
      isOngoing: false,
    });
    expect(parsePeriod("2025 - Present")).toMatchObject({
      startMonth: "",
      startYear: "2025",
      isOngoing: true,
    });
    expect(parsePeriod("Jan - Mar 2024")).toMatchObject({
      startMonth: "01",
      startYear: "2024",
      endMonth: "03",
      endYear: "2024",
    });
  });

  it("writes both years so the About page can sort it", () => {
    const f = {
      ...EMPTY_FORM,
      startMonth: "01",
      startYear: "2024",
      endMonth: "03",
      endYear: "2024",
    };
    expect(formatPeriod(f)).toBe("Jan 2024 - Mar 2024");
    expect(formatPeriod({ ...f, isOngoing: true })).toBe("Jan 2024 - Present");
    expect(formatPeriod({ ...f, endMonth: "01" })).toBe("Jan 2024");
    expect(formatPeriod({ ...f, startYear: "" })).toBe("");
  });

  it("round-trips a role and leaves colour and order out", () => {
    const before = {
      $id: "1",
      role: "Engineer",
      company: "AmaliTech",
      period: "Nov 2026 - Present",
      location: "Accra, Ghana",
      description: "Builds things.",
      achievements: ["One", ""],
      color: "from-success-500 to-success-700",
      order: 2,
    };
    const saved = toSave(toForm(before), before);
    expect(saved).toEqual({
      role: "Engineer",
      company: "AmaliTech",
      location: "Accra, Ghana",
      period: "Nov 2026 - Present",
      description: "Builds things.",
      achievements: ["One"],
    });
  });

  it("keeps a period it can't read", () => {
    const before = { $id: "1", role: "R", company: "C", period: "Summer term" };
    expect(toSave(toForm(before), before).period).toBe("Summer term");
  });
});
