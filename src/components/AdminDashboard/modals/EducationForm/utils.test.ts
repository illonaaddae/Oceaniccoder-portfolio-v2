import { describe, expect, it } from "vitest";
import type { Education } from "@/types";
import { formatPeriod, toForm, toSave } from "./utils";

const HND: Education = {
  $id: "hnd",
  institution: "Accra Technical University",
  degree: "Higher National Diploma (HND) ",
  field: "Computer Science",
  period: "Jan 2023 – Sep 2025",
  achievement: "First Class Honours",
  classHonours: "First Class",
  gpa: "4.3/5.0",
  startDate: "2023-01-01",
  endDate: "2025-09-01",
  isOngoing: false,
  isVisible: true,
  displayOrder: 0,
};

describe("education form", () => {
  it("writes the period the page shows", () => {
    expect(formatPeriod("2023-01-01", "2025-09-01", false)).toBe("Jan 2023 – Sep 2025");
    expect(formatPeriod("2025-11-01", "", true)).toBe("Nov 2025 – Present");
    expect(formatPeriod("2025-05-01", "2025-08-01", false)).toBe("May – Aug 2025");
  });

  it("round-trips a programme without changing what the page shows", () => {
    const saved = toSave(toForm(HND), HND);
    expect(saved).toMatchObject({
      degree: "Higher National Diploma (HND)",
      gpa: "4.3/5.0",
      classHonours: "First Class",
      startDate: "2023-01-01",
      endDate: "2025-09-01",
      period: "Jan 2023 – Sep 2025",
    });
    // Unchanged honours leave her own achievement line alone.
    expect(saved).not.toHaveProperty("achievement");
  });

  it("rewrites the honours line when she changes the honours", () => {
    const form = { ...toForm(HND), honours: "Distinction" };
    expect(toSave(form, HND).achievement).toBe("Distinction");
    expect(toSave({ ...form, honours: "In Progress" }, HND).achievement).toBe("");
  });

  it("reads a GPA with no score as empty, keeping its scale", () => {
    const f = toForm({ ...HND, gpa: "N/A/5.0" });
    expect([f.gpaScore, f.gpaScale]).toEqual(["", "5.0"]);
    expect(toSave(f, HND).gpa).toBe("");
  });

  it("drops the finish date while still studying", () => {
    const f = { ...toForm(HND), isOngoing: true };
    expect(toSave(f, HND)).toMatchObject({ endDate: "", period: "Jan 2023 – Present" });
  });
});
