import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { About } from "@/types";
import { AboutTab } from "./index";
import { DashContext, type DashActions } from "../../shell/DashContext";

vi.mock("../../ImageUpload", () => ({
  default: ({
    value,
    onChange,
    label,
  }: {
    value: string;
    onChange: (v: string) => void;
    label: string;
  }) => (
    <label>
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  ),
}));

const ABOUT: About = {
  $id: "a1",
  title: "Old title",
  story: "Old story",
  yearsExperience: 3,
  studentsMentored: 20,
  techTalks: 2,
  resumeUrl: "/cv",
};

function renderTab(props: Partial<React.ComponentProps<typeof AboutTab>> = {}) {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  const onSave = vi.fn(async () => {});
  render(
    <DashContext.Provider value={dash}>
      <AboutTab theme="light" loading={false} about={ABOUT} onSave={onSave} {...props} />
    </DashContext.Provider>,
  );
  return { dash, onSave };
}

const save = () => screen.getByRole("button", { name: /Save changes/ });

describe("AboutTab", () => {
  it("shows only what the new site reads, as its facts read", () => {
    renderTab();
    expect(screen.getByLabelText("Years building")).toHaveValue("3");
    expect(screen.getByLabelText("Students mentored")).toHaveValue("20");
    expect(screen.getByLabelText("Tech talks given")).toHaveValue("2");
    expect(screen.getByText("20+ students")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Old story")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "My published CV" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("saves the numbers and CV link only, and says so", async () => {
    const { onSave, dash } = renderTab();
    expect(save()).toHaveAttribute("aria-disabled", "true");
    const mentored = screen.getByLabelText("Students mentored");
    await userEvent.clear(mentored);
    await userEvent.type(mentored, "25");
    expect(screen.getByText("25+ students")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        yearsExperience: 3,
        studentsMentored: 25,
        techTalks: 2,
        resumeUrl: "/cv",
        // Words left as the page's own save empty, so the page keeps them.
        aboutSummary: "",
        aboutStory: "",
        aboutSignOff: "",
        aboutBasedIn: "",
        aboutBio: "",
        aboutPhoto: "",
      }),
    );
    expect(dash.toast.success).toHaveBeenCalled();
  });

  it("edits the bio and the page's other words, and can put one back", async () => {
    const { onSave } = renderTab();
    const bio = screen.getByLabelText("Bio");
    expect((bio as HTMLTextAreaElement).value).toMatch(
      /^Illona Addae is a software and AI engineer/,
    );
    expect(screen.queryByRole("button", { name: /Put back the original/ })).not.toBeInTheDocument();
    await userEvent.clear(bio);
    await userEvent.type(bio, "My new bio.");
    await userEvent.clear(screen.getByLabelText("Based in"));
    await userEvent.type(screen.getByLabelText("Based in"), "Kumasi");
    expect(screen.getByText("Kumasi")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Put back the original\s*based in/ }));
    expect(screen.getByLabelText("Based in")).toHaveValue("Accra, Ghana");
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ aboutBio: "My new bio.", aboutBasedIn: "" }),
      ),
    );
  });

  it("keeps a bio in the page's words in step with students mentored", async () => {
    renderTab();
    const mentored = screen.getByLabelText("Students mentored");
    await userEvent.clear(mentored);
    await userEvent.type(mentored, "35");
    expect((screen.getByLabelText("Bio") as HTMLTextAreaElement).value).toMatch(
      /mentored more than 35 students\.$/,
    );
  });

  it("won't save an empty story, and points at it", async () => {
    const { onSave } = renderTab();
    const story = screen.getByLabelText("Your story");
    await userEvent.clear(story);
    await userEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(story).toHaveFocus();
    expect(story).toHaveAttribute("aria-invalid", "true");
  });

  it("shows her saved words, not the old site's story", () => {
    renderTab({ about: { ...ABOUT, aboutSummary: "Saved summary." } });
    expect(screen.getByLabelText("Line under your name")).toHaveValue("Saved summary.");
    expect(screen.getByLabelText("Your story")).not.toHaveValue("Old story");
  });

  it("refuses a number that isn't 1 or more, and points at it", async () => {
    const { onSave } = renderTab();
    const talks = screen.getByLabelText("Tech talks given");
    await userEvent.clear(talks);
    await userEvent.type(talks, "0");
    await userEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(talks).toHaveAttribute("aria-invalid", "true");
    expect(talks).toHaveFocus();
    expect(screen.getByText("A whole number, 1 or more.")).toBeInTheDocument();
  });

  it("links another CV file, and asks for one before saving", async () => {
    const { onSave } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Another file" }));
    await userEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Add a PDF or a link");
    await userEvent.type(screen.getByLabelText("CV file"), "https://x.test/cv.pdf");
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ resumeUrl: "https://x.test/cv.pdf" }),
      ),
    );
  });

  it("keeps the form open with the message when the save fails", async () => {
    const { dash } = renderTab({ onSave: vi.fn(async () => Promise.reject(new Error("offline"))) });
    await userEvent.type(screen.getByLabelText("Years building"), "4");
    await userEvent.click(save());
    await waitFor(() =>
      expect(dash.toast.error).toHaveBeenCalledWith("Couldn't save the About page: offline."),
    );
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("only reads on the public dashboard", () => {
    renderTab({ isReadOnly: true });
    expect(screen.getByLabelText("Years building")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /Save changes/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Another file" })).toBeDisabled();
  });

  it("puts another photo on the About page, and shows the one there now", async () => {
    const { onSave } = renderTab();
    expect(
      screen.getByRole("img", { name: "Illona Addae, as the About page shows her now" }),
    ).toBeInTheDocument();
    userEvent.paste(screen.getByLabelText("Use another photo"), "https://x.test/me.webp");
    expect(screen.getByLabelText("Photo on the About page")).toHaveValue("https://x.test/me.webp");
    await userEvent.click(save());
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ aboutPhoto: "https://x.test/me.webp" }),
      ),
    );
  });
});
