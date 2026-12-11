import { describe, expect, it } from "vitest";
import type { Journey } from "@/types";
import { groupCareer, periodRange } from "./career";

const role = (over: Partial<Journey>): Journey => ({
  $id: over.role ?? "x",
  role: "Role",
  company: "Company",
  period: "2025 - 2026",
  ...over,
});

describe("periodRange", () => {
  it("reads month and year on both ends", () => {
    expect(periodRange("Nov 2025 - Oct 2026")).toEqual({
      start: 2025 * 12 + 10,
      end: 2026 * 12 + 9,
    });
  });
  it("treats Present as open-ended", () => {
    expect(periodRange("Nov 2026 – Present").end).toBe(Number.POSITIVE_INFINITY);
  });
  it("takes a bare year as the whole year", () => {
    expect(periodRange("2025 - 2026")).toEqual({ start: 2025 * 12, end: 2026 * 12 + 11 });
  });
});

describe("groupCareer", () => {
  // Her Career Journey rows as the dashboard returned them on 2026-12-11:
  // the new role was added last and has no Order.
  const rows = [
    role({
      role: "Software Engineer(NSS)",
      company: "AmaliTech",
      period: "Nov 2025 - Oct 2026",
      order: 1,
    }),
    role({ role: "Executive Director", company: "Slint Tech", period: "2025 - Present", order: 2 }),
    role({
      role: "Frontend Developer",
      company: "Freelance & Contract Work",
      period: "2025 - Present",
      order: 3,
    }),
    role({ role: "Coordination Intern", company: "Facio Tech", period: "2025 - 2026", order: 4 }),
    role({ role: "Software Engineer", company: "AmaliTech", period: "Nov 2026 - Present" }),
  ];

  it("puts every role at one company under that company, even when not next to each other", () => {
    const groups = groupCareer(rows);
    expect(groups.map((g) => g.map((j) => j.role))).toEqual([
      ["Software Engineer", "Software Engineer(NSS)"],
      ["Executive Director"],
      ["Frontend Developer"],
      ["Coordination Intern"],
    ]);
  });

  it("matches company names regardless of case and spacing", () => {
    const groups = groupCareer([
      role({ role: "A", company: "AmaliTech", period: "2024 - 2025" }),
      role({ role: "B", company: " amalitech ", period: "2025 - Present" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((j) => j.role)).toEqual(["B", "A"]);
  });

  it("falls back to Order when dates tie", () => {
    const groups = groupCareer([
      role({ role: "Later", company: "Y", period: "2025 - Present", order: 5 }),
      role({ role: "First", company: "X", period: "2025 - Present", order: 1 }),
    ]);
    expect(groups.map((g) => g[0].role)).toEqual(["First", "Later"]);
  });
});
