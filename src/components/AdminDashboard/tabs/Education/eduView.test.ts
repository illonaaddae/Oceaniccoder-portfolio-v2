import { describe, expect, it } from "vitest";
import type { Education } from "@/types";
import { programmeTitle, schoolCount, schoolInitials, siteOrder, statusOf } from "./eduView";

const edu = (o: Partial<Education>): Education => ({
  $id: o.$id ?? "x",
  institution: "Accra Technical University",
  degree: "HND",
  period: "",
  ...o,
});

describe("eduView", () => {
  it("names each programme as the About page does", () => {
    expect(
      programmeTitle(
        edu({ degree: "Bachelor of Science ", field: "B.Sc. Applied AI - 180 ECTS - en" }),
      ),
    ).toBe("Bachelor of Science in Applied AI");
    expect(programmeTitle(edu({ degree: "HND", field: "" }))).toBe("HND");
  });

  it("puts hidden before in progress, so a hidden programme never reads as live", () => {
    expect(statusOf(edu({ isVisible: false, isOngoing: true }))).toBe("hidden");
    expect(statusOf(edu({ isOngoing: true }))).toBe("ongoing");
    expect(statusOf(edu({}))).toBe("done");
  });

  it("orders school by school, newest first, like the page", () => {
    const list = [
      edu({ $id: "hnd", startDate: "2023-01-01" }),
      edu({ $id: "iu", institution: "IU", startDate: "2026-05-01" }),
      edu({ $id: "btech", startDate: "2025-11-01" }),
    ];
    expect(siteOrder(list).map((e) => e.$id)).toEqual(["iu", "btech", "hnd"]);
    expect(schoolCount(list)).toBe(2);
  });

  it("makes initials from the school's name when none are set", () => {
    expect(schoolInitials(edu({}))).toBe("ATU");
    expect(schoolInitials(edu({ initials: "IU" }))).toBe("IU");
  });
});
