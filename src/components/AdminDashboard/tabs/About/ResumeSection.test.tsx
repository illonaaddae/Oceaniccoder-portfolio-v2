import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AboutForm } from "./useAboutForm";

vi.mock("../../ImageUpload", () => ({ default: () => null }));
const { ResumeSection } = await import("./ResumeSection");

function setup(resumeUrl = "") {
  const form = { resumeUrl } as AboutForm;
  const setForm = vi.fn();
  render(
    <ResumeSection
      form={form}
      setForm={setForm}
      theme="dark"
      isReadOnly={false}
      saving={null}
      saved={null}
      onSaveField={vi.fn()}
    />,
  );
  return { setForm };
}

describe("ResumeSection", () => {
  it("fills the CV link with the published CV's address", async () => {
    const { setForm } = setup("https://drive.example.com/old.pdf");
    await userEvent.click(screen.getByRole("button", { name: "Use my published CV" }));
    expect(setForm).toHaveBeenCalledWith(expect.objectContaining({ resumeUrl: "/cv" }));
  });

  it("says when the site already uses the published CV, in a status, keeping the button", () => {
    setup("/cv");
    expect(screen.getByRole("status")).toHaveTextContent(/links to your published CV/);
    expect(screen.getByRole("status")).toHaveTextContent(/Save CV/);
    // The button stays, so pressing it never drops keyboard focus.
    expect(screen.getByRole("button", { name: "Use my published CV" })).toBeVisible();
  });

  it("reads the hint with the button and says nothing before it's used", () => {
    setup("https://drive.example.com/old.pdf");
    expect(screen.getByRole("button", { name: "Use my published CV" })).toHaveAccessibleDescription(
      /Publish it there first, then press Save CV/,
    );
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
