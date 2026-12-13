import { describe, expect, it } from "vitest";
import type { Certification } from "@/types";
import { compareCerts, earnedKey, earnedLabel, matchesSearch, typesInUse } from "./certView";

const cert = (extra: Partial<Certification>): Certification =>
  ({ $id: "x", title: "T", issuer: "I", platform: "P", date: "", ...extra }) as Certification;

describe("certView", () => {
  it("sorts month-and-year dates after a bare year, and unknown dates first", () => {
    expect(earnedKey("May 2026")).toBe(202605);
    expect(earnedKey("2025")).toBe(202500);
    expect(earnedKey("")).toBe(0);
    expect(earnedKey("2025")).toBeLessThan(earnedKey("January 2025"));
    expect(
      compareCerts(cert({ date: "September 2026" }), cert({ date: "July 2026" }), "earned"),
    ).toBeGreaterThan(0);
  });

  it("shortens the month for the list", () => {
    expect(earnedLabel("September 2026")).toBe("Sep 2026");
    expect(earnedLabel("2025")).toBe("2025");
    expect(earnedLabel("")).toBe("");
  });

  it("lists the types in use, most used first", () => {
    const certs = [
      cert({ certificationType: "Career Path" }),
      cert({ certificationType: "Course Completion" }),
      cert({ certificationType: "Course Completion" }),
      cert({}),
    ];
    expect(typesInUse(certs)).toEqual(["Course Completion", "Career Path"]);
  });

  it("searches skills and the credential too", () => {
    const c = cert({ skills: ["Bash"], credential: "ABC-123" });
    expect(matchesSearch(c, "bash")).toBe(true);
    expect(matchesSearch(c, "abc-1")).toBe(true);
    expect(matchesSearch(c, "python")).toBe(false);
  });
});
