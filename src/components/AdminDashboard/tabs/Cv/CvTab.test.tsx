// Made-up people and organisations only.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CvData, CvEntry, CvProfile, CvPublishSummary } from "@/types/cv";
import { ConfirmProvider } from "../../ConfirmContext";

// The CV tab renders every view at once; under coverage in CI a find can take
// just over the default second.
configure({ asyncUtilTimeout: 3000 });

const load = vi.fn();
const setShown = vi.fn();
const reorder = vi.fn();
const saveEntry = vi.fn();
const saveProfile = vi.fn();
const deleteEntry = vi.fn();
const preview = vi.fn();
const draft = vi.fn();
const approveDraft = vi.fn();
const discardDraft = vi.fn();
const importPreview = vi.fn();
const importApply = vi.fn();
const readPdfText = vi.fn();
const publish = vi.fn();
const rollback = vi.fn();
const setAutoUpdate = vi.fn();
const openVersion = vi.fn();
const updatePublic = vi.fn();
const writeWithAi = vi.fn();
const confirmText = vi.fn();
vi.mock("@/utils/pdfText", () => ({ readPdfText: (f: File) => readPdfText(f) }));
vi.mock("@/services/api/cv", () => ({
  cvApi: {
    load: () => load(),
    setShown: (...args: unknown[]) => setShown(...args),
    reorder: (...args: unknown[]) => reorder(...args),
    saveEntry: (...args: unknown[]) => saveEntry(...args),
    saveProfile: (...args: unknown[]) => saveProfile(...args),
    deleteEntry: (...args: unknown[]) => deleteEntry(...args),
    preview: () => preview(),
    draft: (...args: unknown[]) => draft(...args),
    approveDraft: (...args: unknown[]) => approveDraft(...args),
    discardDraft: (...args: unknown[]) => discardDraft(...args),
    importPreview: (...args: unknown[]) => importPreview(...args),
    importApply: (...args: unknown[]) => importApply(...args),
    publish: (...args: unknown[]) => publish(...args),
    rollback: (...args: unknown[]) => rollback(...args),
    setAutoUpdate: (...args: unknown[]) => setAutoUpdate(...args),
    openVersion: (...args: unknown[]) => openVersion(...args),
    updatePublic: (...args: unknown[]) => updatePublic(...args),
    writeWithAi: (...args: unknown[]) => writeWithAi(...args),
    confirmText: (...args: unknown[]) => confirmText(...args),
  },
}));

const { default: CvTab } = await import("./CvTab");

const stamp = { scope: "me" as const, createdAt: "2026-01-01", updatedAt: "2026-01-01" };

function entry(patch: Partial<CvEntry> & Pick<CvEntry, "id" | "section">): CvEntry {
  return {
    ...stamp,
    kind: "entry",
    source: null,
    show: true,
    order: 10,
    fields: {},
    approved: null,
    draft: null,
    sourceNotes: "",
    ...patch,
  };
}

const PROFILE: CvProfile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  header: {
    name: "Ama Mensah",
    title: "Software Engineer",
    lines: ["Kumasi, Ghana", "ama.mensah@example.com"],
    links: [{ label: "Portfolio Website", url: "https://ama-mensah.example.com/" }],
  },
  awards: [{ id: "a1", title: "Dean's List", issuer: "Kumasi Tech", year: "2024" }],
  coCurricular: [],
  skills: [{ id: "s1", label: "Languages", items: "TypeScript, Python" }],
  references: { mode: "on-request", text: "Available upon request" },
  footnotes: [],
};

const HARBOUR = entry({
  id: "entry.projects.cv-1",
  section: "projects",
  fields: { title: "Harbour Tracker" },
  approved: { roleLine: "Solo project", bullets: ["Built a tide alert app."], approvedAt: "x" },
  sourceNotes: "A tide alert app.",
});
const GONE_CERT = entry({
  id: "entry.certifications.c9",
  section: "certifications",
  source: { collection: "certifications", id: "c9" },
  fields: { title: "Old Cloud Badge" },
});

const DATA: CvData = {
  ai: { enabled: true, used: 0, cap: 30 },
  profile: PROFILE,
  entries: [HARBOUR, GONE_CERT],
  sources: {
    education: [],
    journey: [
      {
        $id: "j1",
        role: "Software Engineer",
        company: "Brightpath Software",
        period: "2025 to now",
        achievements: ["Built scheduling features."],
      },
    ],
    projects: [{ $id: "p1", title: "Clinic Scheduler" }],
    certifications: [],
  },
  sections: {
    education: [],
    experience: [{ id: "entry.experience.j1", show: true, orphan: false }],
    projects: [
      { id: "entry.projects.p1", show: true, orphan: false },
      { id: "entry.projects.cv-1", show: true, orphan: false },
    ],
    certifications: [{ id: "entry.certifications.c9", show: true, orphan: true }],
  },
  warnings: [],
  publish: null,
  version: '"v1"',
};

function renderTab() {
  return render(
    <ConfirmProvider>
      <CvTab theme="light" />
    </ConfirmProvider>,
  );
}

// Sections shows one at a time: a section's region is reached through its tab.
const SECTION_TAB: Record<string, string> = {
  Education: "Education",
  "Achievements and awards": "Awards",
  "Work experience": "Experience",
  "Projects and research": "Projects",
  Certifications: "Certifications",
  "Co-curricular activities": "Activities",
  Skills: "Skills",
};
const openTab = async (tab: string) =>
  userEvent.click(await screen.findByRole("button", { name: tab }));
const region = async (name: string) => {
  const tab = SECTION_TAB[name];
  if (tab) {
    // Not caught: a tab that never appears should fail here, not as a
    // missing region 3 seconds later.
    const button = await screen.findByRole("button", { name: tab });
    if (button.getAttribute("aria-pressed") === "false") await userEvent.click(button);
  }
  return screen.findByRole("region", { name });
};
const row = (list: HTMLElement, name: string) =>
  within(list).getByRole("listitem", { name: new RegExp(name) });
// Each entry opens in a side drawer named after it: edits, AI drafts and delete live there.
const openRow = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.findByRole("dialog", { name });
};
const closeDrawer = () => userEvent.keyboard("{Escape}");

beforeEach(() => {
  for (const fn of [
    setShown,
    reorder,
    saveEntry,
    saveProfile,
    deleteEntry,
    preview,
    draft,
    approveDraft,
    discardDraft,
    publish,
    rollback,
    setAutoUpdate,
    openVersion,
    updatePublic,
    writeWithAi,
    confirmText,
  ])
    fn.mockReset().mockResolvedValue({});
  load.mockReset().mockResolvedValue(DATA);
});

describe("CvTab sections", () => {
  it("lists site and CV-only items in CV order, with what each one needs", async () => {
    renderTab();
    const projects = await region("Projects and research");
    const names = within(projects)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(names).toEqual(["Clinic Scheduler", "Harbour Tracker"]);

    const clinic = row(projects, "Clinic Scheduler");
    expect(within(clinic).getByText("From your site")).toBeInTheDocument();
    expect(within(clinic).getByText("Needs CV text")).toBeInTheDocument();
    expect(within(clinic).queryByText("Waiting for approval")).toBeNull();
    const harbour = row(projects, "Harbour Tracker");
    expect(within(harbour).getByText("CV only")).toBeInTheDocument();
    expect(within(harbour).queryByText("Needs CV text")).toBeNull();

    // A live site item can only be hidden; a CV-only one can be deleted, from its drawer.
    expect(within(harbour).queryByRole("button", { name: /Delete/ })).toBeNull();
    expect(
      within(await openRow("Harbour Tracker")).getByRole("button", {
        name: "Delete Harbour Tracker",
      }),
    ).toBeVisible();
    await closeDrawer();
    expect(
      within(await openRow("Clinic Scheduler")).queryByRole("button", { name: /Delete/ }),
    ).toBeNull();
    await closeDrawer();

    const jobs = await region("Work experience");
    expect(
      within(row(jobs, "Brightpath Software")).getByText("Software Engineer · 2025 to now"),
    ).toBeVisible();

    const certs = await region("Certifications");
    const gone = row(certs, "Old Cloud Badge");
    expect(within(gone).getByText("Site item deleted")).toBeInTheDocument();
    expect(within(gone).queryByRole("switch")).toBeNull();

    // The profile lists have their own tabs.
    expect(within(await region("Achievements and awards")).getByText("Dean's List")).toBeVisible();
    expect(within(await region("Skills")).getByText("TypeScript, Python")).toBeVisible();
  });

  it("hides an item with the loaded version and reloads", async () => {
    renderTab();
    await openTab("Experience");
    const toggle = await screen.findByRole("switch", { name: "Show on CV: Brightpath Software" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await userEvent.click(toggle);
    expect(setShown).toHaveBeenCalledWith("entry.experience.j1", false, '"v1"');
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Brightpath Software hidden from the CV")).toBeInTheDocument();
  });

  it("moves an item down by sending the whole section in its new order", async () => {
    renderTab();
    const projects = await region("Projects and research");
    expect(
      within(projects).getByRole("button", { name: "Move Clinic Scheduler up" }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(
      within(projects).getByRole("button", { name: "Move Clinic Scheduler down" }),
    );
    expect(reorder).toHaveBeenCalledWith(
      "projects",
      ["entry.projects.cv-1", "entry.projects.p1"],
      '"v1"',
    );
  });

  it("saves approved text written by hand for a site job, keeping it shown", async () => {
    renderTab();
    await openTab("Experience");
    await userEvent.click(await screen.findByRole("button", { name: "Brightpath Software" }));
    const form = screen.getByRole("form", { name: "Edit Brightpath Software" });
    // The site's value shows as a hint in an empty override.
    expect(within(form).getByLabelText("Organisation")).toHaveAttribute(
      "placeholder",
      "Brightpath Software",
    );
    await userEvent.type(within(form).getByLabelText("Role line"), "Software Engineer (Contract)");
    await userEvent.type(
      within(form).getByLabelText("Bullets"),
      "Built bookings.{enter}{enter}Ran demos.",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(saveEntry).toHaveBeenCalledWith(
      {
        section: "experience",
        source: { collection: "journey", id: "j1" },
        show: true,
        fields: { org: "", location: "", title: "", period: "" },
        approved: {
          roleLine: "Software Engineer (Contract)",
          bullets: ["Built bookings.", "Ran demos."],
        },
      },
      '"v1"',
    );
    // Focus goes back to the button that opened the form.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Brightpath Software" })).toHaveFocus(),
    );
  });

  it("refuses a role line with no bullets before calling the server", async () => {
    renderTab();
    await openTab("Experience");
    await userEvent.click(await screen.findByRole("button", { name: "Brightpath Software" }));
    const form = screen.getByRole("form", { name: "Edit Brightpath Software" });
    await userEvent.type(within(form).getByLabelText("Role line"), "Lead");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("Add at least one bullet");
    expect(within(form).getByLabelText("Bullets")).toHaveFocus();
    expect(saveEntry).not.toHaveBeenCalled();
  });

  it("adds a CV-only project with its drafting notes", async () => {
    renderTab();
    await openTab("Projects");
    await userEvent.click(
      await screen.findByRole("button", { name: "Add to Projects and research" }),
    );
    const form = screen.getByRole("form", { name: "Add to Projects and research" });
    await userEvent.type(within(form).getByLabelText(/^Title/), "River Survey");
    await userEvent.type(within(form).getByLabelText("Notes for drafting"), "Mapped a river.");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    expect(saveEntry).toHaveBeenCalledWith(
      {
        section: "projects",
        source: null,
        show: true,
        fields: { title: "River Survey", period: "", subtitle: "" },
        approved: null,
        sourceNotes: "Mapped a river.",
      },
      '"v1"',
    );
  });

  it("edits a CV-only entry by its id and keeps its notes", async () => {
    renderTab();
    await openTab("Projects");
    await userEvent.click(await screen.findByRole("button", { name: "Harbour Tracker" }));
    const form = screen.getByRole("form", { name: "Edit Harbour Tracker" });
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(saveEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "entry.projects.cv-1",
        source: null,
        sourceNotes: "A tide alert app.",
        approved: { roleLine: "Solo project", bullets: ["Built a tide alert app."] },
      }),
      '"v1"',
    );
  });

  it("deletes a CV-only entry after confirming", async () => {
    renderTab();
    await openTab("Projects");
    const drawer = await openRow("Harbour Tracker");
    await userEvent.click(within(drawer).getByRole("button", { name: "Delete Harbour Tracker" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteEntry).toHaveBeenCalledWith("entry.projects.cv-1", '"v1"'));
  });

  it("deletes an orphaned entry", async () => {
    renderTab();
    await openTab("Certifications");
    const drawer = await openRow("Old Cloud Badge");
    expect(within(drawer).getByText(/Its site item was deleted/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole("button", { name: "Delete Old Cloud Badge" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() =>
      expect(deleteEntry).toHaveBeenCalledWith("entry.certifications.c9", '"v1"'),
    );
  });

  it("adds an award to the top of the list by saving the whole profile", async () => {
    renderTab();
    await openTab("Awards");
    await userEvent.click(
      await screen.findByRole("button", { name: "Add to Achievements and awards" }),
    );
    const form = screen.getByRole("form", { name: "Add award" });
    await userEvent.type(within(form).getByLabelText(/^Award/), "Hackathon winner");
    await userEvent.type(within(form).getByLabelText("Year"), "2025");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));

    const [profile, version] = saveProfile.mock.calls[0];
    expect(version).toBe('"v1"');
    expect(profile.header).toEqual(PROFILE.header);
    expect(profile.skills).toEqual(PROFILE.skills);
    expect(profile.awards).toEqual([
      { id: expect.stringMatching(/^cv-/), title: "Hackathon winner", issuer: "", year: "2025" },
      PROFILE.awards[0],
    ]);
  });

  it("edits and deletes an award from its drawer", async () => {
    renderTab();
    await openTab("Awards");
    const drawer = await openRow("Dean's List");
    const form = within(drawer).getByRole("form", { name: "Edit Dean's List" });
    await userEvent.clear(within(form).getByLabelText("Year"));
    await userEvent.type(within(form).getByLabelText("Year"), "2023");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(saveProfile.mock.calls[0][0].awards).toEqual([{ ...PROFILE.awards[0], year: "2023" }]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Dean's List" })).toHaveFocus());

    await userEvent.click(
      within(await openRow("Dean's List")).getByRole("button", { name: "Delete Dean's List" }),
    );
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() => expect(saveProfile.mock.calls[1][0].awards).toEqual([]));
  });

  it("shows a refused change next to the item", async () => {
    setShown.mockRejectedValue(new Error("Something changed since this loaded."));
    renderTab();
    await openTab("Projects");
    await userEvent.click(
      await screen.findByRole("switch", { name: "Show on CV: Clinic Scheduler" }),
    );
    const projects = await region("Projects and research");
    expect(await within(row(projects, "Clinic Scheduler")).findByRole("alert")).toHaveTextContent(
      "Something changed since this loaded.",
    );
  });

  it("shows a refused move next to the item", async () => {
    reorder.mockRejectedValue(
      new Error(
        "This section changed since it loaded, so it can't be reordered. Refresh and try again.",
      ),
    );
    renderTab();
    const projects = await region("Projects and research");
    await userEvent.click(
      within(row(projects, "Clinic Scheduler")).getByRole("button", {
        name: "Move Clinic Scheduler down",
      }),
    );
    expect(await within(row(projects, "Clinic Scheduler")).findByRole("alert")).toHaveTextContent(
      "can't be reordered",
    );
  });

  it("gives every action button a 44px target", async () => {
    renderTab();
    const projects = await region("Projects and research");
    for (const button of within(projects).getAllByRole("button"))
      // rd-btn and fin-quiet are 44px or taller in the redesign CSS.
      expect(button.className).toMatch(/\b(min-h-11|rd-btn|fin-quiet|cv-row-open)\b/);
  });

  it("shows a failed load with a way to retry", async () => {
    load.mockReset().mockRejectedValue(new Error("Couldn't reach the server."));
    renderTab();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach the server.");
    expect(screen.getByText("Couldn't load your CV. Try Refresh.")).toBeInTheDocument();
  });
});

describe("CvTab checklist and labels", () => {
  const steps = async () =>
    within(await screen.findByRole("list", { name: "Your CV, step by step" }));

  it("lists the steps with what is done and what is left", async () => {
    renderTab();
    const list = await steps();
    const items = list.getAllByRole("listitem").map((li) => li.textContent);
    expect(items[0]).toMatch(/Your header.*Done/);
    expect(items[1]).toMatch(/Projects need CV text \(1 left\)/);
    expect(items[2]).toMatch(/Preview/);
    expect(items[3]).toMatch(/Publish/);
    expect(items[3]).not.toMatch(/Coming soon|Done/);
  });

  it("opens Publish, and shows Done once published", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    renderTab();
    const list = await steps();
    expect(list.getAllByRole("listitem")[3].textContent).toMatch(/Publish.*Done/);
    await userEvent.click(list.getByRole("button", { name: "Publish" }));
    expect(screen.getByRole("heading", { name: "Public CV" })).toBeVisible();
  });

  it("opens Profile and Preview, and goes to the first project needing text", async () => {
    renderTab();
    const list = await steps();
    await userEvent.click(list.getByRole("button", { name: "Your header" }));
    expect(screen.getByRole("textbox", { name: /^Name/ })).toBeVisible();

    await userEvent.click(list.getByRole("button", { name: "Projects need CV text (1 left)" }));
    const clinic = screen.getByRole("heading", { level: 3, name: "Clinic Scheduler" });
    expect(clinic).toBeVisible();
    await waitFor(() => expect(clinic).toHaveFocus());

    preview.mockResolvedValue({ pdf: "JVBERi0=", pages: 1, warnings: [] });
    await userEvent.click(list.getByRole("button", { name: "Preview" }));
    expect(
      screen.getByRole("region", { name: "Projects and research", hidden: true }),
    ).not.toBeVisible();
  });

  it("says in a site item's drawer that edits change only the CV", async () => {
    renderTab();
    await openTab("Experience");
    const drawer = await openRow("Brightpath Software");
    expect(within(drawer).getByText(/change only the CV/)).toBeInTheDocument();
  });

  it("gives Up, Down and Edit the bordered style", async () => {
    renderTab();
    const harbour = row(await region("Projects and research"), "Harbour Tracker");
    for (const name of ["Move Harbour Tracker up", "Move Harbour Tracker down", "Harbour Tracker"])
      expect(within(harbour).getByRole("button", { name }).className).not.toMatch(
        /border-transparent/,
      );
  });
});

describe("CvTab profile", () => {
  it("saves the header and footnotes with the lists as they were", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Profile" }));
    expect(screen.getByText("Available upon request")).toBeInTheDocument();
    const title = screen.getByLabelText(/^Title/);
    await userEvent.clear(title);
    await userEvent.type(title, "Frontend Engineer");
    await userEvent.type(screen.getByRole("textbox", { name: "Footnotes" }), "*A made-up footnote");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(saveProfile).toHaveBeenCalledWith(
      {
        header: { ...PROFILE.header, title: "Frontend Engineer" },
        awards: PROFILE.awards,
        coCurricular: [],
        skills: PROFILE.skills,
        references: PROFILE.references,
        footnotes: ["*A made-up footnote"],
      },
      '"v1"',
    );
  });

  it("keeps an unsaved profile edit while another view is open", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Profile" }));
    const title = screen.getByLabelText(/^Title/);
    await userEvent.clear(title);
    await userEvent.type(title, "Staff Engineer");
    await userEvent.click(screen.getByRole("button", { name: "Sections" }));
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Staff Engineer");
  });

  it("keeps an unsaved profile edit through a reload that left the header alone, and saves on the new version", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Profile" }));
    const title = screen.getByLabelText(/^Title/);
    await userEvent.clear(title);
    await userEvent.type(title, "Staff Engineer");
    // Another change (an award, say) moved the store on; the header is as it was.
    load.mockResolvedValue({
      ...DATA,
      profile: { ...PROFILE, awards: [] },
      version: '"v2"',
    });
    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.getAllByRole("status").some((el) => el.textContent?.startsWith("Updated")),
      ).toBe(true),
    );
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Staff Engineer");

    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    const [saved, version] = saveProfile.mock.calls[0];
    expect(version).toBe('"v2"');
    expect(saved.header.title).toBe("Staff Engineer");
    expect(saved.awards).toEqual([]);
  });

  it("refills the profile form when the saved header changed", async () => {
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Profile" }));
    load.mockResolvedValue({
      ...DATA,
      profile: { ...PROFILE, header: { ...PROFILE.header, title: "Principal Engineer" } },
      version: '"v2"',
    });
    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue("Principal Engineer"));
  });

  it("shows a refused profile save", async () => {
    saveProfile.mockRejectedValue(
      new Error("Something changed since this loaded. Refresh to see the latest."),
    );
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Profile" }));
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Refresh to see the latest.");
  });

  it("leaves the import on Fill it in myself even when clicked the moment it appears", async () => {
    load.mockReset().mockResolvedValue({ ...DATA, profile: null });
    renderTab();
    // No pause between the import appearing and the click, as on a busy
    // machine: the click lands before the tab's after-render work runs.
    const start = await screen.findByRole("region", { name: "Get started" });
    fireEvent.click(within(start).getByRole("button", { name: "Fill it in myself" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Get started" })).not.toBeInTheDocument(),
    );
  });

  it("needs a name before the first profile save, and the lists wait for it", async () => {
    load.mockReset().mockResolvedValue({ ...DATA, profile: null });
    renderTab();
    await userEvent.click(
      within(await region("Get started")).getByRole("button", { name: "Fill it in myself" }),
    );
    await userEvent.click(
      within(await region("Skills")).getByRole("button", {
        name: "Add your name in Profile first",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    // The browser's own check stops the empty required name.
    expect(screen.getByRole("textbox", { name: /^Name/ })).toBeInvalid();
    expect(saveProfile).not.toHaveBeenCalled();
  });
});

describe("CvTab preview", () => {
  const createObjectURL = vi.fn(() => "blob:cv-preview");
  const revokeObjectURL = vi.fn();
  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the built PDF, its page count and warnings, and frees it on leaving", async () => {
    preview.mockResolvedValue({
      pdfBase64: window.btoa("%PDF-1.3 made up"),
      pages: 4,
      warnings: [
        {
          code: "waiting-for-approval",
          entryId: "entry.projects.p1",
          message: '"Clinic Scheduler" is waiting for approval, so it is left off the CV.',
        },
        { code: "pages", entryId: null, message: "The CV runs to 4 pages; the current one is 3." },
      ],
    });
    const { unmount } = renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Build preview" }));

    const frame = await screen.findByTitle("CV preview");
    expect(frame).toHaveAttribute("src", "blob:cv-preview");
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(screen.getByText(/^4 pages, built/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download preview" })).toHaveAttribute(
      "href",
      "blob:cv-preview",
    );
    const warnings = screen.getByRole("region", { name: "Warnings" });
    expect(within(warnings).getAllByRole("listitem")).toHaveLength(2);
    expect(within(warnings).getByText(/runs to 4 pages/)).toBeInTheDocument();

    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:cv-preview");
  });

  it("reads the warnings out when a build finishes", async () => {
    preview.mockResolvedValue({
      pdfBase64: window.btoa("%PDF-1.3 made up"),
      pages: 2,
      warnings: [
        { code: "pages", entryId: null, message: "The CV runs to 4 pages; the current one is 3." },
      ],
    });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Build preview" }));
    await screen.findByTitle("CV preview");
    const status = screen
      .getAllByRole("status")
      .find((el) => el.textContent?.startsWith("Preview built"));
    expect(status).toHaveTextContent(
      "Preview built: 2 pages, 1 warning. The CV runs to 4 pages; the current one is 3.",
    );
  });

  it("frees a PDF that arrives after the tab has closed", async () => {
    let finish: (value: unknown) => void = () => {};
    preview.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Build preview" }));
    unmount();
    finish({ pdfBase64: window.btoa("%PDF-1.3 made up"), pages: 1, warnings: [] });
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:cv-preview"));
  });

  it("shows why a preview couldn't be built", async () => {
    preview.mockRejectedValue(new Error("There is nothing to put on the CV yet."));
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Build preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("nothing to put on the CV");
    expect(screen.queryByTitle("CV preview")).toBeNull();
  });
});

describe("CV tab on the read-only dashboard", () => {
  it("never renders or loads there, and does for the admin", async () => {
    const { TabContentExtra } = await import("../../TabContentExtra");
    type Props = Parameters<typeof TabContentExtra>[0];
    const props = { activeTab: "cv", theme: "light", loading: false } as Props;

    const { unmount } = render(<TabContentExtra {...props} isReadOnly />);
    expect(screen.queryByRole("heading", { name: "CV" })).toBeNull();
    expect(load).not.toHaveBeenCalled();
    unmount();

    render(
      <ConfirmProvider>
        <TabContentExtra {...props} isReadOnly={false} />
      </ConfirmProvider>,
    );
    expect(await screen.findByRole("heading", { name: "CV" })).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  }, 30_000);
});

describe("CvTab AI drafts", () => {
  const DRAFTED: CvData = {
    ...DATA,
    entries: [
      ...DATA.entries,
      entry({
        id: "entry.projects.p1",
        section: "projects",
        source: { collection: "projects", id: "p1" },
        draft: {
          roleLine: "Personal project | Web app | Developer",
          bullets: ["Built a booking flow.", "Added reminders."],
          warnings: ["No dates given."],
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      }),
    ],
  };

  it("drafts a project and says so", async () => {
    let finish: (v: unknown) => void = () => {};
    draft.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderTab();
    const projects = await region("Projects and research");
    expect(within(projects).getByText("AI drafts today: 0 of 30")).toBeInTheDocument();
    const button = within(await openRow("Clinic Scheduler")).getByRole("button", {
      name: "Draft with AI: Clinic Scheduler",
    });
    await userEvent.click(button);
    expect(draft).toHaveBeenCalledWith("entry.projects.p1", '"v1"');
    expect(button).toHaveTextContent("Drafting…");
    expect(button).toHaveAccessibleName("Drafting: Clinic Scheduler");
    expect(button).toHaveAttribute("aria-disabled", "true");
    load.mockResolvedValue(DRAFTED);
    finish({ entry: DRAFTED.entries[2] });
    await waitFor(() =>
      expect(
        screen
          .getAllByRole("status")
          .some((el) => el.textContent === "Draft ready for Clinic Scheduler"),
      ).toBe(true),
    );
    expect(
      await screen.findByRole("region", { name: "AI draft for Clinic Scheduler" }),
    ).toBeInTheDocument();
  });

  it("reloads after a failed draft so the count and version are current", async () => {
    draft.mockRejectedValue(new Error("The AI's answer couldn't be used. Try again."));
    renderTab();
    const projects = await region("Projects and research");
    load.mockResolvedValue({ ...DATA, version: '"v2"', ai: { enabled: true, used: 1, cap: 30 } });
    const drawer = await openRow("Clinic Scheduler");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Draft with AI: Clinic Scheduler" }),
    );
    expect(await within(drawer).findByRole("alert")).toHaveTextContent(
      "The AI's answer couldn't be used. Try again.",
    );
    await closeDrawer();
    expect(await within(projects).findByText("AI drafts today: 1 of 30")).toBeInTheDocument();
  });

  it("reviews an imported experience draft, with no AI button and no role line needed", async () => {
    const imported = entry({
      id: "entry.experience.j1",
      section: "experience",
      source: { collection: "journey", id: "j1" },
      draft: {
        roleLine: "",
        bullets: ["Built the scheduling app.", "Ran the release."],
        warnings: [],
        createdAt: "2026-12-05T10:00:00.000Z",
      },
    });
    load.mockResolvedValue({ ...DATA, entries: [...DATA.entries, imported] });
    approveDraft.mockResolvedValue({ entry: imported });
    renderTab();
    await region("Work experience");
    const drawer = await openRow("Brightpath Software");
    expect(within(drawer).queryByRole("button", { name: /with AI/ })).toBeNull();
    const panel = within(drawer).getByRole("region", { name: /AI draft for Brightpath/ });
    await userEvent.click(within(panel).getByRole("button", { name: "Approve" }));
    expect(approveDraft).toHaveBeenCalledWith(
      "entry.experience.j1",
      { roleLine: "", bullets: ["Built the scheduling app.", "Ran the release."] },
      '"v1"',
    );
  });

  it("offers no drafting when AI is off", async () => {
    load.mockResolvedValue({ ...DATA, ai: { enabled: false, used: 0, cap: 30 } });
    renderTab();
    const projects = await region("Projects and research");
    expect(within(projects).queryByText(/AI drafts today/)).toBeNull();
    expect(
      within(await openRow("Clinic Scheduler")).queryByRole("button", { name: /with AI/ }),
    ).toBeNull();
  });

  it("says when today's drafts are used up", async () => {
    load.mockResolvedValue({ ...DATA, ai: { enabled: true, used: 30, cap: 30 } });
    renderTab();
    await region("Projects and research");
    const drawer = await openRow("Clinic Scheduler");
    expect(within(drawer).queryByRole("button", { name: /with AI/ })).toBeNull();
    expect(within(drawer).getByText("No AI drafts left today.")).toBeInTheDocument();
  });

  it("starts an imported draft's empty role line with the line the CV prints", async () => {
    const craigtec = entry({
      id: "entry.projects.cv-2",
      section: "projects",
      fields: { title: "Craigtec Engineering", subtitle: "Client Project | Booking app" },
      draft: {
        roleLine: "",
        bullets: ["Built the booking flow."],
        warnings: [],
        createdAt: "2026-12-05T10:00:00.000Z",
      },
    });
    load.mockResolvedValue({
      ...DATA,
      entries: [...DATA.entries, craigtec],
      sections: {
        ...DATA.sections,
        projects: [...DATA.sections.projects, { id: craigtec.id, show: true, orphan: false }],
      },
    });
    renderTab();
    await region("Projects and research");
    const panel = within(await openRow("Craigtec Engineering")).getByRole("region", {
      name: "AI draft for Craigtec Engineering",
    });
    const roleLine = within(panel).getByLabelText("Role line");
    expect(roleLine).toHaveValue("Client Project | Booking app");
    expect(roleLine).toHaveAccessibleDescription(/printed under the project's name/);
  });

  it("shows a draft to edit, labelled as AI, and approves the edited text", async () => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    const projects = await region("Projects and research");
    expect(within(row(projects, "Clinic Scheduler")).getByText("Draft")).toBeInTheDocument();
    const panel = within(await openRow("Clinic Scheduler")).getByRole("region", {
      name: "AI draft for Clinic Scheduler",
    });
    expect(
      within(panel).getByText("Written by AI. Check every line before approving."),
    ).toBeInTheDocument();
    expect(within(panel).getByText("No dates given.")).toBeInTheDocument();
    const second = within(panel).getByLabelText("Bullet 2");
    await userEvent.clear(second);
    await userEvent.type(second, "Sent reminders by text.");
    await userEvent.click(within(panel).getByRole("button", { name: "Approve" }));
    expect(approveDraft).toHaveBeenCalledWith(
      "entry.projects.p1",
      {
        roleLine: "Personal project | Web app | Developer",
        bullets: ["Built a booking flow.", "Sent reminders by text."],
      },
      '"v1"',
    );
    await waitFor(() =>
      expect(
        screen.getAllByRole("status").some((el) => el.textContent === "Approved Clinic Scheduler"),
      ).toBe(true),
    );
  });

  it("drops empty bullets and needs at least one", async () => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    await openTab("Projects");
    await openRow("Clinic Scheduler");
    const panel = await screen.findByRole("region", { name: "AI draft for Clinic Scheduler" });
    await userEvent.clear(within(panel).getByLabelText("Bullet 2"));
    await userEvent.click(within(panel).getByRole("button", { name: "Approve" }));
    expect(approveDraft.mock.calls[0][1].bullets).toEqual(["Built a booking flow."]);
    // The panel ignores presses until that save and its reload are done.
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: "Approve" })).not.toHaveAttribute(
        "aria-disabled",
      ),
    );

    approveDraft.mockClear();
    await userEvent.clear(within(panel).getByLabelText("Bullet 1"));
    await userEvent.click(within(panel).getByRole("button", { name: "Approve" }));
    expect(approveDraft).not.toHaveBeenCalled();
    expect(within(panel).getByRole("alert")).toHaveTextContent("Keep at least one bullet.");
    const first = within(panel).getByLabelText("Bullet 1");
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-invalid", "true");
    expect(first).toHaveAccessibleDescription(/Keep at least one bullet\./);
  });

  it("discards a draft after asking", async () => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    await openTab("Projects");
    await openRow("Clinic Scheduler");
    const panel = await screen.findByRole("region", { name: "AI draft for Clinic Scheduler" });
    await userEvent.click(within(panel).getByRole("button", { name: "Discard" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Discard the draft for Clinic Scheduler?");
    await userEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(discardDraft).toHaveBeenCalledWith("entry.projects.p1", '"v1"'));
  });

  it.each([
    ["Approve", false],
    ["Discard", true],
  ])("moves focus to the Draft button after %s", async (name, confirms) => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    await openTab("Projects");
    await openRow("Clinic Scheduler");
    const panel = await screen.findByRole("region", { name: "AI draft for Clinic Scheduler" });
    load.mockResolvedValue(DATA);
    await userEvent.click(within(panel).getByRole("button", { name }));
    if (confirms) {
      const dialog = await screen.findByRole("alertdialog");
      await userEvent.click(within(dialog).getByRole("button", { name }));
    }
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Draft with AI: Clinic Scheduler" })).toHaveFocus(),
    );
  });

  it("asks before closing a drawer with unsaved draft edits, even from the editor's Cancel", async () => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    await region("Projects and research");
    const drawer = await openRow("Clinic Scheduler");
    const panel = within(drawer).getByRole("region", { name: "AI draft for Clinic Scheduler" });
    await userEvent.type(within(panel).getByLabelText("Role line"), " edited");

    await userEvent.click(within(drawer).getByRole("button", { name: "Cancel" }));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Discard your unsaved changes?");
    await userEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    expect(within(panel).getByLabelText("Role line")).toHaveValue(
      "Personal project | Web app | Developer edited",
    );

    await closeDrawer();
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(approveDraft).not.toHaveBeenCalled();
  });

  it("closes a drawer straight away when nothing was typed", async () => {
    load.mockResolvedValue(DRAFTED);
    renderTab();
    await region("Projects and research");
    await openRow("Clinic Scheduler");
    await closeDrawer();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows why a draft was refused", async () => {
    draft.mockRejectedValue(
      new Error("You've used today's 30 AI drafts. Write this one by hand or try tomorrow."),
    );
    renderTab();
    await region("Projects and research");
    const drawer = await openRow("Clinic Scheduler");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Draft with AI: Clinic Scheduler" }),
    );
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("30 AI drafts");
  });
});

describe("CvTab AI project text", () => {
  const announced = () =>
    screen
      .getAllByRole("status")
      .map((el) => el.textContent)
      .join(" ");
  // Two site projects with no CV text: Clinic Scheduler (p1) and Ferry Times (p2).
  const TWO_WAITING: CvData = {
    ...DATA,
    sources: {
      ...DATA.sources,
      projects: [...DATA.sources.projects, { $id: "p2", title: "Ferry Times" }],
    },
    sections: {
      ...DATA.sections,
      projects: [...DATA.sections.projects, { id: "entry.projects.p2", show: true, orphan: false }],
    },
  };
  const bulk = (name = "Write CV text with AI for 2 projects") =>
    screen.findByRole("button", { name });

  it("labels AI text and marks it as checked", async () => {
    load.mockResolvedValue({
      ...DATA,
      entries: [
        ...DATA.entries,
        entry({
          id: "entry.projects.p1",
          section: "projects",
          source: { collection: "projects", id: "p1" },
          approved: { roleLine: "Solo project", bullets: ["Built it."], approvedAt: "x", by: "ai" },
        }),
      ],
    });
    renderTab();
    const projects = await region("Projects and research");
    const item = row(projects, "Clinic Scheduler");
    expect(within(item).getByText("Written by AI · check it")).toBeInTheDocument();
    expect(within(row(projects, "Harbour Tracker")).queryByText(/Written by AI/)).toBeNull();
    await userEvent.click(
      within(await openRow("Clinic Scheduler")).getByRole("button", {
        name: "Mark as checked: Clinic Scheduler",
      }),
    );
    expect(confirmText).toHaveBeenCalledWith("entry.projects.p1", '"v1"');
    await waitFor(() => expect(announced()).toMatch(/Marked Clinic Scheduler as checked/));
  });

  it("saves on the CV's newest version and text after marking it as checked in the drawer", async () => {
    const aiEntry = entry({
      id: "entry.projects.p1",
      section: "projects",
      source: { collection: "projects", id: "p1" },
      approved: { roleLine: "Solo project", bullets: ["Built it."], approvedAt: "x", by: "ai" },
    });
    load.mockResolvedValueOnce({ ...DATA, entries: [...DATA.entries, aiEntry] }).mockResolvedValue({
      ...DATA,
      version: '"v2"',
      entries: [
        ...DATA.entries,
        {
          ...aiEntry,
          approved: { ...aiEntry.approved!, bullets: ["Built it, checked."], by: "admin" },
        },
      ],
    });
    renderTab();
    await openTab("Projects");
    const drawer = await openRow("Clinic Scheduler");
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Mark as checked: Clinic Scheduler" }),
    );
    await waitFor(() => expect(announced()).toMatch(/Marked Clinic Scheduler as checked/));
    const form = within(drawer).getByRole("form", { name: "Edit Clinic Scheduler" });
    await waitFor(() =>
      expect(within(form).getByLabelText(/Bullets/)).toHaveValue("Built it, checked."),
    );
    await userEvent.click(within(form).getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(saveEntry).toHaveBeenCalled());
    expect(saveEntry.mock.calls[0][1]).toBe('"v2"');
    expect(saveEntry.mock.calls[0][0].approved.bullets).toEqual(["Built it, checked."]);
  });

  it("writes every waiting project in order, saying how far it is, then reloads", async () => {
    load.mockResolvedValue(TWO_WAITING);
    let finish: (v: unknown) => void = () => {};
    writeWithAi
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce({ status: "written" });
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    await waitFor(() => expect(announced()).toMatch(/Writing 1 of 2…/));
    expect(load).toHaveBeenCalledTimes(1);
    finish({ status: "written" });
    await waitFor(() => expect(announced()).toMatch(/Wrote CV text for 2 projects/));
    expect(writeWithAi.mock.calls).toEqual([["entry.projects.p1"], ["entry.projects.p2"]]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(updatePublic).not.toHaveBeenCalled();
  });

  it("stops at the daily cap with its message, keeping what was written", async () => {
    load.mockResolvedValue(TWO_WAITING);
    writeWithAi
      .mockResolvedValueOnce({ status: "written" })
      .mockRejectedValueOnce(new Error("No AI drafts left today. Try again tomorrow."));
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    const projects = await region("Projects and research");
    expect(await within(projects).findByRole("alert")).toHaveTextContent(
      "No AI drafts left today. Try again tomorrow. Wrote 1 of 2.",
    );
    expect(writeWithAi).toHaveBeenCalledTimes(2);
  });

  it("updates the public CV once at the end when it's published", async () => {
    load.mockResolvedValue({
      ...TWO_WAITING,
      publish: {
        current: 1,
        synced: 1,
        paused: false,
        behind: null,
        latestUrl: "https://example.com/cv.pdf",
        versions: [],
      },
    });
    writeWithAi.mockResolvedValue({ status: "written" });
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    await waitFor(() => expect(updatePublic).toHaveBeenCalledTimes(1));
    expect(updatePublic).toHaveBeenCalledWith('"v1"');
  });

  it("is hidden when AI is off or nothing is waiting", async () => {
    load.mockResolvedValue({ ...TWO_WAITING, ai: { enabled: false, used: 0, cap: 30 } });
    const first = renderTab();
    await region("Projects and research");
    expect(screen.queryByRole("button", { name: /Write CV text with AI/ })).toBeNull();
    first.unmount();
    load.mockResolvedValue({ ...DATA, sections: { ...DATA.sections, projects: [] } });
    renderTab();
    await region("Projects and research");
    expect(screen.queryByRole("button", { name: /Write CV text with AI/ })).toBeNull();
  });

  const PUBLISHED = {
    current: 1,
    synced: 1,
    paused: false,
    behind: null,
    latestUrl: "https://example.com/cv.pdf",
    versions: [],
  };

  it("shows what the AI flagged on its text", async () => {
    load.mockResolvedValue({
      ...DATA,
      entries: [
        ...DATA.entries,
        entry({
          id: "entry.projects.p1",
          section: "projects",
          source: { collection: "projects", id: "p1" },
          approved: {
            roleLine: "Solo project",
            bullets: ["Built it."],
            approvedAt: "x",
            by: "ai",
            warnings: ["No user numbers were given."],
          },
        }),
      ],
    });
    renderTab();
    await region("Projects and research");
    expect(
      within(await openRow("Clinic Scheduler")).getByText("No user numbers were given."),
    ).toBeInTheDocument();
  });

  it("keeps focus on the button when the first project fails", async () => {
    load.mockResolvedValue(TWO_WAITING);
    writeWithAi.mockRejectedValue(new Error("The AI service had a problem. Try again."));
    renderTab();
    await openTab("Projects");
    const button = await bulk();
    await userEvent.click(button);
    await screen.findByText(/Wrote 0 of 2\./);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Write CV text with AI for 2 projects" }),
      ).toHaveFocus(),
    );
    expect(updatePublic).not.toHaveBeenCalled();
  });

  it("counts only the projects it wrote", async () => {
    load.mockResolvedValue(TWO_WAITING);
    writeWithAi
      .mockResolvedValueOnce({ status: "written" })
      .mockResolvedValueOnce({ status: "kept" });
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    await waitFor(() => expect(announced()).toMatch(/Wrote CV text for 1 project\b/));
  });

  it("leaves a paused public CV alone", async () => {
    load.mockResolvedValue({ ...TWO_WAITING, publish: { ...PUBLISHED, paused: true } });
    writeWithAi.mockResolvedValue({ status: "written" });
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    await waitFor(() => expect(announced()).toMatch(/Wrote CV text for 2 projects/));
    expect(updatePublic).not.toHaveBeenCalled();
  });

  it("says when the public CV couldn't be updated", async () => {
    load.mockResolvedValue({ ...TWO_WAITING, publish: PUBLISHED });
    writeWithAi.mockResolvedValue({ status: "written" });
    updatePublic.mockRejectedValue(new Error("Blob down"));
    renderTab();
    await openTab("Projects");
    await userEvent.click(await bulk());
    expect(
      await within(await region("Projects and research")).findByRole("alert"),
    ).toHaveTextContent("Couldn't update the public CV; use Update it now.");
  });

  it("names one project in the singular", async () => {
    renderTab();
    await openTab("Projects");
    expect(await bulk("Write CV text with AI for 1 project")).toBeInTheDocument();
  });
});

describe("CvTab import", () => {
  const EMPTY: CvData = { ...DATA, profile: null };
  const PREVIEW = {
    header: {
      name: "Ama Mensah",
      title: "Software Engineer",
      lines: ["Kumasi, Ghana"],
      links: [],
    },
    awards: [{ title: "Best Project", issuer: "", year: "2024" }],
    coCurricular: [],
    skills: [{ label: "Languages", items: "TypeScript" }],
    footnotes: [],
    items: [
      {
        key: "experience:0",
        section: "experience",
        fields: { org: "Brightpath Software", title: "Software Engineer" },
        text: { roleLine: "", bullets: ["Built it."] },
        match: {
          entryId: "entry.experience.j1",
          label: "Brightpath Software",
          source: { collection: "journey", id: "j1" },
        },
      },
      {
        key: "projects:0",
        section: "projects",
        fields: { title: "Brand New Tool" },
        text: { roleLine: "Personal project | CLI", bullets: ["Made a tool."] },
        match: null,
      },
      {
        key: "education:0",
        section: "education",
        fields: { org: "Coastal University", subtitle: "BSc" },
        text: null,
        match: null,
      },
    ],
  };
  const pdf = () => new File(["%PDF"], "cv.pdf", { type: "application/pdf" });

  beforeEach(() => {
    load.mockResolvedValue(EMPTY);
    for (const fn of [importPreview, importApply, readPdfText]) fn.mockReset();
  });

  it("offers to import or fill in by hand when the CV is empty", async () => {
    renderTab();
    const start = await region("Get started");
    const input = within(start).getByLabelText("Import my current CV (PDF)");
    expect(input).toHaveAttribute("type", "file");
    await userEvent.click(within(start).getByRole("button", { name: "Fill it in myself" }));
    expect(screen.queryByRole("region", { name: "Get started" })).toBeNull();
    expect(await region("Projects and research")).toBeVisible();
  });

  it("names the file while it is read, since the file box empties itself", async () => {
    readPdfText.mockReturnValue(new Promise<string>(() => {}));
    renderTab();
    const start = await region("Get started");
    await userEvent.upload(within(start).getByLabelText("Import my current CV (PDF)"), pdf());
    expect(within(start).getByRole("status")).toHaveTextContent(
      "Reading cv.pdf. This can take half a minute…",
    );
  });

  it("names the AI service that is set in the privacy note", async () => {
    load.mockResolvedValue({
      ...EMPTY,
      ai: { enabled: true, used: 0, cap: 30, service: "OpenAI" },
    });
    const first = renderTab();
    const note = () =>
      within(screen.getByRole("region", { name: "Get started" })).getByText(
        /stays on this computer/,
      );
    await region("Get started");
    expect(note()).toHaveTextContent("sent to OpenAI to sort into sections");
    expect(note()).not.toHaveTextContent(/Google/);
    first.unmount();
    load.mockResolvedValue({
      ...EMPTY,
      ai: { enabled: true, used: 0, cap: 30, service: "Google Gemini" },
    });
    renderTab();
    await region("Get started");
    expect(note()).toHaveTextContent("Google Gemini");
    expect(note()).toHaveTextContent(/free tier/);
  });

  it("offers the import again from the checklist after filling in by hand", async () => {
    renderTab();
    await userEvent.click(
      within(await region("Get started")).getByRole("button", { name: "Fill it in myself" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Import my CV" }));
    expect(await region("Get started")).toBeVisible();
  });

  it("offers to import the CV again once the header is filled", async () => {
    load.mockResolvedValue(DATA);
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: "Import my CV again" }));
    expect(await region("Get started")).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Import my current CV (PDF)")).toHaveFocus());
  });

  it("leaves the import when the owner opens another view", async () => {
    renderTab();
    await region("Get started");
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.queryByRole("region", { name: "Get started" })).toBeNull();
    expect(screen.getByRole("textbox", { name: /^Name/ })).toBeVisible();
  });

  it("marks its buttons unavailable while the CV is read", async () => {
    let finish: (text: string) => void = () => {};
    readPdfText.mockReturnValue(new Promise<string>((r) => (finish = r)));
    importPreview.mockResolvedValue(PREVIEW);
    renderTab();
    const start = await region("Get started");
    await userEvent.upload(within(start).getByLabelText("Import my current CV (PDF)"), pdf());
    expect(within(start).getByRole("button", { name: "Fill it in myself" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    finish("The CV text");
    expect(await region("Here's what we found")).toBeInTheDocument();
  });

  it("shows nothing to import from a PDF without text, and calls no AI", async () => {
    readPdfText.mockRejectedValue(
      new Error(
        "This PDF has no text to read. Fill it in yourself, or export the CV as a PDF from Word or Docs.",
      ),
    );
    renderTab();
    const start = await region("Get started");
    await userEvent.upload(within(start).getByLabelText("Import my current CV (PDF)"), pdf());
    expect(await within(start).findByRole("alert")).toHaveTextContent("This PDF has no text");
    expect(importPreview).not.toHaveBeenCalled();
  });

  it("reviews what was found and adds only the ticked items", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockResolvedValue({ added: 1, kept: 2, profileFilled: ["name"] });
    renderTab();
    const start = await region("Get started");
    await userEvent.upload(within(start).getByLabelText("Import my current CV (PDF)"), pdf());
    expect(importPreview).toHaveBeenCalledWith("The CV text", '"v1"');

    const review = await region("Here's what we found");
    await waitFor(() =>
      expect(within(review).getByRole("heading", { name: "Here's what we found" })).toHaveFocus(),
    );
    const job = within(review).getByRole("checkbox", { name: "Brightpath Software" });
    expect(job).toBeChecked();
    expect(job).toHaveAccessibleDescription(/Matches your site's Brightpath Software/);
    expect(
      within(review).getByRole("checkbox", { name: "Brand New Tool" }),
    ).toHaveAccessibleDescription(/New, CV only/);
    expect(within(review).getByRole("checkbox", { name: "Header: Ama Mensah" })).toBeChecked();
    await userEvent.click(within(review).getByRole("checkbox", { name: "Coastal University" }));
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));

    expect(importApply).toHaveBeenCalledWith(
      {
        header: PREVIEW.header,
        awards: PREVIEW.awards,
        coCurricular: [],
        skills: PREVIEW.skills,
        footnotes: [],
        items: PREVIEW.items
          .filter((i) => i.section !== "education")
          .map(({ section, fields, text }) => ({ section, fields, text })),
      },
      '"v1"',
    );
    await waitFor(() =>
      expect(
        screen
          .getAllByRole("status")
          .some((el) => el.textContent === "Added 1 item with your CV's points for 2 items"),
      ).toBe(true),
    );
    expect(screen.queryByRole("region", { name: "Here's what we found" })).toBeNull();
    expect(await region("Projects and research")).toBeVisible();
  });

  it("sends an empty header when the header is unticked", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockResolvedValue({ added: 0, kept: 0, profileFilled: [] });
    renderTab();
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    const review = await region("Here's what we found");
    await userEvent.click(within(review).getByRole("checkbox", { name: "Header: Ama Mensah" }));
    await userEvent.click(within(review).getByRole("checkbox", { name: "Skills (1)" }));
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    expect(importApply.mock.calls[0][0]).toMatchObject({
      header: { name: "", title: "", lines: [], links: [] },
      skills: [],
      awards: PREVIEW.awards,
    });
  });

  it("lets the owner untick a header that has no name", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue({
      ...PREVIEW,
      header: { name: "", title: "", lines: ["Kumasi, Ghana"], links: [] },
    });
    importApply.mockResolvedValue({ added: 0, kept: 0, profileFilled: [] });
    renderTab();
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    const review = await region("Here's what we found");
    await userEvent.click(within(review).getByRole("checkbox", { name: "Header (no name found)" }));
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    expect(importApply.mock.calls[0][0].header).toEqual({
      name: "",
      title: "",
      lines: [],
      links: [],
    });
  });

  it("says the CV's own points go on as written", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue(PREVIEW);
    renderTab();
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    const review = await region("Here's what we found");
    expect(
      within(review).getByText(/Your CV will match this PDF: its points, dates and order/),
    ).toBeVisible();
    expect(within(review).queryByText(/drafts for you to approve/)).toBeNull();
  });

  it("lands on the open section tab's heading after adding", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockResolvedValue({ added: 1, kept: 1, profileFilled: ["name"] });
    renderTab();
    await region("Get started");
    await userEvent.click(screen.getByRole("button", { name: "Sections" }));
    await openTab("Projects");
    await userEvent.click(screen.getByRole("button", { name: "Back to the CV import" }));
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    const review = await region("Here's what we found");
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Projects and research" })).toHaveFocus(),
    );
  });

  it("puts focus on the file picker after Choose another PDF", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockResolvedValue(PREVIEW);
    renderTab();
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    const review = await region("Here's what we found");
    await userEvent.click(within(review).getByRole("button", { name: "Choose another PDF" }));
    await waitFor(() => expect(screen.getByLabelText("Import my current CV (PDF)")).toHaveFocus());
  });

  const reviewed = async () => {
    readPdfText.mockResolvedValue("The CV text");
    renderTab();
    await userEvent.upload(
      within(await region("Get started")).getByLabelText("Import my current CV (PDF)"),
      pdf(),
    );
    return region("Here's what we found");
  };

  it("reloads after a failed add so trying again carries the new version", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockRejectedValue(
      new Error("Your CV changed in another tab. Refresh and try again."),
    );
    const review = await reviewed();
    const loads = load.mock.calls.length;
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    expect(await within(review).findByRole("alert")).toHaveTextContent("changed in another tab");
    await waitFor(() => expect(load.mock.calls.length).toBe(loads + 1));
  });

  it("says when the header and lists wait for a name", async () => {
    importPreview.mockResolvedValue({
      ...PREVIEW,
      header: { name: "", title: "", lines: ["Kumasi, Ghana"], links: [] },
    });
    importApply.mockResolvedValue({ added: 1, kept: 0, profileFilled: [] });
    const review = await reviewed();
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    await waitFor(() =>
      expect(
        screen
          .getAllByRole("status")
          .some((el) =>
            /Add your name in Profile to add your header and lists/.test(el.textContent ?? ""),
          ),
      ).toBe(true),
    );
  });

  it("keeps a reviewed import while the owner looks at another view", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    await reviewed();
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.queryByRole("region", { name: "Here's what we found" })).toBeNull();
    // Nothing is on the CV until it is added, so every view says so.
    expect(
      screen.getByText(/Your CV import isn't added yet\. Your header, awards, skills/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Review and add" }));
    expect(await region("Here's what we found")).toBeVisible();
    expect(importPreview).toHaveBeenCalledTimes(1);
  });

  it("ticks an item from anywhere on its row and focuses Sections after adding", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockResolvedValue({ added: 1, kept: 1, profileFilled: ["name"] });
    const review = await reviewed();
    const box = within(review).getByRole("checkbox", { name: "Brand New Tool" });
    await userEvent.click(document.getElementById(box.getAttribute("aria-describedby")!)!);
    expect(within(review).getByRole("checkbox", { name: "Brand New Tool" })).not.toBeChecked();
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Education"));
    expect(document.activeElement?.tagName).toBe("H2");
  });

  it("keeps the review and its error when the reload after a refused add brings a name", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    importApply.mockRejectedValue(
      new Error("Your CV changed in another tab. Refresh and try again."),
    );
    const review = await reviewed();
    load.mockResolvedValue(DATA);
    await userEvent.click(within(review).getByRole("button", { name: "Add to my CV" }));
    expect(await within(review).findByRole("alert")).toHaveTextContent("changed in another tab");
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("region", { name: "Here's what we found" })).toBeVisible();
  });

  it("puts focus on the review's heading after Review and add, so it's heard first", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    await reviewed();
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    await userEvent.click(screen.getByRole("button", { name: "Review and add" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Here's what we found" })).toHaveFocus(),
    );
  });

  it("offers no second import button while a read CV waits", async () => {
    importPreview.mockResolvedValue(PREVIEW);
    await reviewed();
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.getByRole("button", { name: "Review and add" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Import my CV" })).toBeNull();
  });

  it("keeps the plain way back when no CV was read yet", async () => {
    renderTab();
    await region("Get started");
    await userEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(screen.queryByText(/isn't added yet/)).toBeNull();
    expect(screen.getByRole("button", { name: "Back to the CV import" })).toBeVisible();
  });

  it("keeps the panel and shows why when the import fails", async () => {
    readPdfText.mockResolvedValue("The CV text");
    importPreview.mockRejectedValue(new Error("The AI's answer couldn't be used. Try again."));
    renderTab();
    const start = await region("Get started");
    await userEvent.upload(within(start).getByLabelText("Import my current CV (PDF)"), pdf());
    expect(await within(start).findByRole("alert")).toHaveTextContent(
      "The AI's answer couldn't be used. Try again.",
    );
    expect(screen.getByRole("region", { name: "Get started" })).toBeInTheDocument();
  });
});

const VERSION = (version: number, trigger: string, day: string) => ({
  version,
  file: `v000${version}-202612${day}.pdf`,
  pages: 2,
  bytes: 40000,
  hash: `h${version}`,
  trigger,
  publishedAt: `2026-12-${day}T10:00:00.000Z`,
});

const PUBLISHED: CvPublishSummary = {
  current: 2,
  synced: 2,
  paused: false,
  behind: null,
  latestUrl: "https://media.example.com/cv/illona-addae-cv.pdf",
  versions: [VERSION(2, "Edited a project", "04"), VERSION(1, "You published", "03")],
};

describe("CvTab publish", () => {
  async function openPublish() {
    renderTab();
    await screen.findByRole("list", { name: "Your CV, step by step" });
    const pill = screen
      .getAllByRole("button", { name: "Publish" })
      .find((b) => b.hasAttribute("aria-pressed")) as HTMLElement;
    await userEvent.click(pill);
    return screen.getByRole("heading", { name: "Public CV" }).closest("section") as HTMLElement;
  }
  const announced = () =>
    screen
      .getAllByRole("status")
      .map((el) => el.textContent)
      .join(" ");
  const confirmWith = async (label: string) =>
    userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: label }),
    );

  it("publishes for the first time after a confirm, and says so", async () => {
    publish.mockResolvedValue({ status: "published", version: 1 });
    await openPublish();
    await userEvent.click(screen.getByRole("button", { name: "Publish my CV" }));
    expect(publish).not.toHaveBeenCalled();
    await confirmWith("Publish");
    expect(publish).toHaveBeenCalledWith('"v1"');
    await waitFor(() => expect(announced()).toMatch(/Published version 1/));
    // Focus moves after the render that announces, so it is waited for too.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Public CV" })).toHaveFocus());
  });

  it("says why a publish failed and keeps focus on the button", async () => {
    publish.mockRejectedValue(
      new Error("There is nothing to put on the CV yet. Add your profile first."),
    );
    await openPublish();
    const button = screen.getByRole("button", { name: "Publish my CV" });
    await userEvent.click(button);
    await confirmWith("Publish");
    expect(await screen.findByRole("alert")).toHaveTextContent("nothing to put on the CV yet");
    // The closing dialog hands focus back; wait for it rather than race it.
    await waitFor(() => expect(button).toHaveFocus());
    expect(button).not.toHaveAttribute("aria-disabled");
  });

  it("shows the public link and every version, newest first, the live one marked", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    await openPublish();
    const link = screen.getByRole("link", { name: /Open your public CV/ });
    expect(link.getAttribute("href")).toMatch(/illona-addae-cv\.pdf\?v=2$/);
    const history = screen.getByRole("list", { name: "Published versions" });
    // Safari drops list semantics from unstyled lists without the role.
    expect(history).toHaveAttribute("role", "list");
    const items = within(history).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/Version 2.*Live.*2 pages.*Edited a project/),
      expect.stringMatching(/Version 1.*2 pages.*You published/),
    ]);
    expect(within(items[0]).queryByRole("button", { name: /Roll back/ })).toBeNull();
    expect(within(items[1]).getByRole("button", { name: "Roll back to version 1" })).toBeVisible();
  });

  it("rolls back after a confirm and says updates are paused", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    rollback.mockResolvedValue({ version: 1 });
    await openPublish();
    await userEvent.click(screen.getByRole("button", { name: "Roll back to version 1" }));
    await confirmWith("Roll back");
    expect(rollback).toHaveBeenCalledWith(1, '"v1"');
    await waitFor(() =>
      expect(announced()).toMatch(/Rolled back to version 1\. Automatic updates are paused/),
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Public CV" })).toHaveFocus());
  });

  it("pauses and turns automatic updates back on", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    await openPublish();
    await userEvent.click(screen.getByRole("button", { name: "Pause automatic updates" }));
    expect(setAutoUpdate).toHaveBeenCalledWith(false, '"v1"');
    await waitFor(() => expect(screen.getByRole("heading", { name: "Public CV" })).toHaveFocus());

    load.mockResolvedValue({ ...DATA, publish: { ...PUBLISHED, paused: true } });
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(
      await screen.findByText(/Automatic updates are paused\. Version 2 stays live/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Turn automatic updates back on" }));
    expect(setAutoUpdate).toHaveBeenLastCalledWith(true, '"v1"');
  });

  it("opens an old version in a tab opened on the click, then points it at the link", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    openVersion.mockResolvedValue({ url: "https://media.example.com/cv-archive/v0001.pdf?sig=x" });
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as ReturnType<typeof window.open>);
    await openPublish();
    await userEvent.click(
      screen.getByRole("button", { name: "Open version 1 (opens in a new tab)" }),
    );
    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() =>
      expect(tab.location.href).toBe("https://media.example.com/cv-archive/v0001.pdf?sig=x"),
    );
    expect(tab.opener).toBeNull();
    expect(openVersion).toHaveBeenCalledWith(1);
    open.mockRestore();
  });

  it("closes the new tab and says why when an old version can't be opened", async () => {
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    openVersion.mockRejectedValue(new Error("That version doesn't exist."));
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as ReturnType<typeof window.open>);
    await openPublish();
    await userEvent.click(
      screen.getByRole("button", { name: "Open version 1 (opens in a new tab)" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("That version doesn't exist.");
    expect(tab.close).toHaveBeenCalled();
    // A later open that works clears the message.
    openVersion.mockResolvedValue({ url: "https://media.example.com/cv-archive/v0001.pdf?sig=x" });
    await userEvent.click(
      screen.getByRole("button", { name: "Open version 1 (opens in a new tab)" }),
    );
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    open.mockRestore();
  });

  it("says when the public CV is behind, and updates it", async () => {
    load.mockResolvedValue({
      ...DATA,
      publish: { ...PUBLISHED, behind: { at: "x", message: "Couldn't update the public CV." } },
    });
    updatePublic.mockResolvedValue({ status: "synced", version: 2 });
    renderTab();
    expect(await screen.findByText("Your public CV is behind.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    load.mockResolvedValue({ ...DATA, publish: PUBLISHED });
    await userEvent.click(screen.getByRole("button", { name: "Update it now" }));
    expect(updatePublic).toHaveBeenCalledWith('"v1"');
    expect(publish).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Your public CV is behind.")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Your CV, step by step" })).toHaveFocus(),
    );
  });

  it("is behind when the public file is an older version than the live one", async () => {
    load.mockResolvedValue({ ...DATA, publish: { ...PUBLISHED, synced: 1 } });
    renderTab();
    expect(await screen.findByText("Your public CV is behind.")).toBeVisible();
  });
});

describe("CvTab section tabs", () => {
  it("shows one section at a time, Education first", async () => {
    renderTab();
    expect(await screen.findByRole("region", { name: "Education" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Projects and research" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(screen.getByRole("region", { name: "Projects and research" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Projects" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("region", { name: "Education" })).toBeNull();
  });

  it("opens the Projects tab from the checklist's projects step", async () => {
    load.mockResolvedValue({ ...DATA, entries: [], profile: PROFILE });
    renderTab();
    await userEvent.click(await screen.findByRole("button", { name: /Projects need CV text/ }));
    expect(screen.getByRole("button", { name: "Projects" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("region", { name: "Projects and research" })).toBeVisible();
  });
});
