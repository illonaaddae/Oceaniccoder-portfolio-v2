import { describe, expect, it } from "vitest";
import type { Journey } from "@/types";
import { companyCount, companyInitials, periodLabel, siteOrder, statusOf } from "./journeyView";

const job = (over: Partial<Journey>): Journey => ({
  $id: over.role ?? "x",
  role: "Engineer",
  company: "AmaliTech",
  period: "2025 - Present",
  ...over,
});

describe("journeyView", () => {
  it("marks an open-ended role current", () => {
    expect(statusOf(job({ period: "Nov 2026 - Present" }))).toBe("current");
    expect(statusOf(job({ period: "Nov 2025 - Oct 2026" }))).toBe("past");
  });

  it("orders like the About page: a company's roles together, newest first", () => {
    const list = [
      job({ role: "Intern", company: "Facio Tech", period: "2025 - 2026" }),
      job({ role: "NSS", company: "AmaliTech", period: "Nov 2025 - Oct 2026" }),
      job({ role: "Engineer", company: "AmaliTech", period: "Nov 2026 - Present" }),
    ];
    expect(siteOrder(list).map((j) => j.role)).toEqual(["Engineer", "NSS", "Intern"]);
  });

  it("counts a company once however it is spaced or cased", () => {
    expect(
      companyCount([
        job({ company: "AmaliTech" }),
        job({ company: " amalitech " }),
        job({ company: "Slint Tech" }),
      ]),
    ).toBe(2);
  });

  it("uses the page's dash and short initials", () => {
    expect(periodLabel(job({ period: "Nov 2025 - Oct 2026" }))).toBe("Nov 2025 – Oct 2026");
    expect(companyInitials(job({ company: "AmaliTech" }))).toBe("AT");
    expect(companyInitials(job({ company: "Slint Tech" }))).toBe("ST");
    expect(companyInitials(job({ company: "Client projects" }))).toBe("CP");
  });
});
