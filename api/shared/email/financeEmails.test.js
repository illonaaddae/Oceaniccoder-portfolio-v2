// @vitest-environment node
import { describe, it, expect } from "vitest";
const { billReminder } = await import("./financeEmails.js");

const view = (bills) => ({
  subject: "Bills",
  link: "https://oceaniccoder.dev/admin/dashboard",
  bills,
});

describe("billReminder", () => {
  it("escapes bill names in the html and keeps them plain in the text", () => {
    const { html, text } = billReminder(
      view([{ name: "A&B <x>", left: "GHS 1.00", overdue: false, when: "due today (9 Dec)" }]),
    );
    expect(html).toContain("A&amp;B &lt;x&gt;");
    expect(html).not.toContain("<x>");
    expect(text).toContain("A&B <x>: GHS 1.00 left, due today (9 Dec).");
    expect(text).toContain("https://oceaniccoder.dev/admin/dashboard");
  });

  it("leads with overdue when any bill is, and counts the bills", () => {
    const soon = { name: "Gym", left: "GHS 1.00", overdue: false, when: "due tomorrow (10 Dec)" };
    const late = { name: "Water", left: "GHS 1.00", overdue: true, when: "overdue since 5 Dec" };
    expect(billReminder(view([soon])).html).toMatch(/Bills due soon[\s\S]*A bill needs paying/);
    expect(billReminder(view([late, soon])).html).toMatch(
      /Bills overdue[\s\S]*2 bills need paying/,
    );
  });
});
