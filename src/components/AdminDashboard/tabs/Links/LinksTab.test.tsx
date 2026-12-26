import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { DEFAULT_LINKS_PAGE, type LinksPage } from "@/redesign/links/model";
import { getAdminLinksPage, saveLinksPage, UNREADABLE } from "@/services/api/linksPage";
import { getTraffic } from "@/services/api/insights";
import { DashContext } from "../../shell/DashContext";
import { clearLeaveGuard } from "../../shell/leaveGuard";
import { clearTrafficCache } from "../Traffic/useTraffic";
import LinksTab from "./LinksTab";

vi.mock("@/services/api/linksPage", () => ({
  UNREADABLE: "Your saved links page couldn't be read.",
  getAdminLinksPage: vi.fn(),
  saveLinksPage: vi.fn(),
}));
vi.mock("@/services/api/insights", () => ({ getTraffic: vi.fn() }));

const toast = { success: vi.fn(), error: vi.fn() };
const pristine = window.structuredClone(DEFAULT_LINKS_PAGE);

function Where() {
  return <p data-testid="where">{useLocation().search}</p>;
}

function renderTab() {
  const user = userEvent;
  render(
    <MemoryRouter initialEntries={["/admin/dashboard?tab=links"]}>
      <DashContext.Provider value={{ toast, refreshWaiting: () => {} }}>
        <Link to={{ search: "?tab=blog" }}>Blog tab</Link>
        <Where />
        <LinksTab theme="light" />
      </DashContext.Provider>
    </MemoryRouter>,
  );
  return user;
}

function withRow(page: LinksPage = window.structuredClone(DEFAULT_LINKS_PAGE)) {
  vi.mocked(getAdminLinksPage).mockResolvedValue({ rowId: "row1", etag: "etag-1", page });
}

const noRow = () =>
  vi.mocked(getAdminLinksPage).mockResolvedValue({
    rowId: null,
    etag: null,
    page: window.structuredClone(DEFAULT_LINKS_PAGE),
  });

/** A saved page with a section she added, holding the featured item. */
function withSetup() {
  const page = window.structuredClone(DEFAULT_LINKS_PAGE);
  page.sections.push({
    id: "setup",
    kind: "section",
    title: "My tech setup",
    visible: true,
    layout: "cards",
    items: [
      {
        id: "desk",
        title: "Desk",
        url: "https://x.com/desk",
        subtitle: "",
        size: "half",
        visible: true,
      },
    ],
  });
  page.featuredId = "desk";
  withRow(page);
}

const savedPage = (call = 0) => vi.mocked(saveLinksPage).mock.calls[call][1];
const saveButton = () => screen.getByRole("button", { name: /^Save/ });

beforeEach(() => {
  vi.resetAllMocks();
  clearTrafficCache();
  clearLeaveGuard();
  vi.mocked(saveLinksPage).mockResolvedValue({ rowId: "row1", etag: "etag-2" });
  vi.mocked(getTraffic).mockResolvedValue({
    events: [
      { key: "link_tap:instagram", count: 7 },
      { key: "link_tap:about", count: 1 },
      { key: "subscribe", count: 3 },
    ],
  } as never);
});

describe("LinksTab", () => {
  it("groups the panels for two columns, the save bar outside both", async () => {
    withRow();
    renderTab();
    const form = await screen.findByRole("form", { name: "Links page" });
    const cols = Array.from(form.querySelectorAll(":scope > .lt-col"));
    const titles = (col: Element) =>
      Array.from(col.querySelectorAll(":scope > section h2")).map((h) => h.textContent);
    expect(cols.map(titles)).toEqual([
      ["Header", "Bio", "Featured"],
      ["Sections", "Per-platform links"],
    ]);
    expect(form.querySelector(":scope > .lt-bar")).not.toBeNull();
  });

  it("saves an item turned off", async () => {
    withRow();
    const user = renderTab();
    const kind = await screen.findByRole("switch", { name: "Show Kind words" });
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    await user.click(kind);
    expect(kind).toHaveAttribute("aria-checked", "false");
    await user.click(saveButton());
    expect(saveLinksPage).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveLinksPage).mock.calls[0][0]).toBe("row1");
    expect(vi.mocked(saveLinksPage).mock.calls[0][2]).toBe("etag-1");
    const more = savedPage().sections.find((s) => s.id === "more");
    expect(more?.kind === "section" && more.items.find((i) => i.id === "kind-words")).toMatchObject(
      { visible: false },
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    expect(DEFAULT_LINKS_PAGE).toEqual(pristine);
  });

  it("saves YouTube moved above LinkedIn", async () => {
    withRow();
    const user = renderTab();
    const up = await screen.findByRole("button", { name: "Move YouTube up" });
    await user.click(up);
    await waitFor(() => expect(up).toHaveFocus());
    await user.click(saveButton());
    const socials = savedPage().sections[0];
    expect(socials.kind === "section" && socials.items.map((i) => i.id)).toEqual([
      "instagram",
      "youtube",
      "linkedin",
      "tiktok",
      "github",
      "x",
    ]);
    expect(DEFAULT_LINKS_PAGE).toEqual(pristine);
  });

  it("moves a section with its Down button", async () => {
    withRow();
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Move Socials down" }));
    await user.click(saveButton());
    expect(savedPage().sections.map((s) => s.id)).toEqual([
      "message",
      "socials",
      "blog",
      "website",
      "more",
    ]);
  });

  it("keeps the change and says so when the page changed meanwhile", async () => {
    withRow();
    vi.mocked(saveLinksPage).mockRejectedValue(
      Object.assign(new Error("This item changed meanwhile. Reload and try again."), {
        status: 409,
      }),
    );
    const user = renderTab();
    const kind = await screen.findByRole("switch", { name: "Show Kind words" });
    await user.click(kind);
    await user.click(saveButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("This changed meanwhile. Reload and try again."),
    );
    expect(kind).toHaveAttribute("aria-checked", "false");
    expect(saveButton()).not.toHaveAttribute("aria-disabled");
  });

  it("shows the server's reason when it refuses the page", async () => {
    withRow();
    vi.mocked(saveLinksPage).mockRejectedValue(
      Object.assign(new Error("The bio is longer than 400 characters"), { status: 400 }),
    );
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    await user.click(saveButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Couldn't save the links page: The bio is longer than 400 characters",
      ),
    );
  });

  it("saves a copy of the starting links when there is no row", async () => {
    noRow();
    const user = renderTab();
    expect(await screen.findByText("Your page shows the starting links.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use the starting links" }));
    expect(saveLinksPage).toHaveBeenCalledWith(null, DEFAULT_LINKS_PAGE, null);
    expect(savedPage()).not.toBe(DEFAULT_LINKS_PAGE);
    await waitFor(() =>
      expect(screen.queryByText("Your page shows the starting links.")).not.toBeInTheDocument(),
    );
  });

  it("shows an error, not an editor, when the saved page can't be read", async () => {
    vi.mocked(getAdminLinksPage).mockRejectedValue(new Error(UNREADABLE));
    const user = renderTab();
    expect(await screen.findByText(UNREADABLE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    withRow();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("switch", { name: "Show Kind words" })).toBeInTheDocument();
    expect(saveLinksPage).not.toHaveBeenCalled();
  });

  it("copies each per-platform link exactly", async () => {
    withRow();
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Copy the TikTok link" }));
    expect(writeText).toHaveBeenLastCalledWith("https://oceaniccoder.dev/links?utm_source=tiktok");
    await user.click(screen.getByRole("button", { name: "Copy the GitHub link" }));
    expect(writeText).toHaveBeenLastCalledWith("https://oceaniccoder.dev/links?utm_source=github");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied"));
    expect(screen.getAllByRole("button", { name: /^Copy the .* link$/ })).toHaveLength(6);
  });

  it("saves the photo hero header", async () => {
    withRow();
    const user = renderTab();
    await user.click(await screen.findByRole("combobox", { name: /Header style/ }));
    await user.click(screen.getByRole("option", { name: "Photo hero" }));
    await user.click(saveButton());
    expect(savedPage().header).toEqual({ style: "hero", photoUrl: "" });
  });

  it("goes back to the site headshot", async () => {
    const page = window.structuredClone(DEFAULT_LINKS_PAGE);
    page.header = {
      style: "round",
      photoUrl: "https://oceaniccodermedia.blob.core.windows.net/media/a/me.webp",
    };
    withRow(page);
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Use my site headshot" }));
    await user.click(saveButton());
    expect(savedPage().header.photoUrl).toBe("");
  });

  it("holds Save while the header photo link isn't https", async () => {
    withRow();
    const user = renderTab();
    const header = await screen.findByRole("region", { name: "Header" });
    await user.type(within(header).getByLabelText(/Or paste a link/), "http://x.com/me.png");
    expect(within(header).getByText("Use a photo link that starts with https://")).toBeVisible();
    await user.click(saveButton());
    expect(saveLinksPage).not.toHaveBeenCalled();
  });

  it("shows each item's taps from the last 30 days", async () => {
    withRow();
    renderTab();
    const insta = await screen.findByRole("listitem", { name: "Instagram" });
    expect(await within(insta).findByText(/7 taps/)).toBeInTheDocument();
    const about = screen.getByRole("listitem", { name: "About me" });
    expect(await within(about).findByText(/1 tap\b/)).toBeInTheDocument();
  });

  it("deletes an item after asking, and drops it as the featured card", async () => {
    withRow();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Delete Instagram" }));
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("listitem", { name: "Instagram" })).not.toBeInTheDocument(),
    );
    expect(toast.success).toHaveBeenCalledWith("Deleted Instagram. Save to update your page.");
    await user.click(saveButton());
    expect(savedPage().featuredId).toBeNull();
    confirmSpy.mockRestore();
  });

  it("adds a link through the drawer and saves the page", async () => {
    withRow();
    const user = renderTab();
    const socials = await screen.findByRole("region", { name: "Socials" });
    await user.click(within(socials).getByRole("button", { name: "Add a link" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Title/), "My playlist");
    user.paste(
      within(dialog).getByRole("textbox", { name: "Link" }),
      "https://open.spotify.com/playlist/abc",
    );
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(saveLinksPage).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await user.click(saveButton());
    const saved = savedPage().sections[0];
    expect(saved.kind === "section" && saved.items[saved.items.length - 1]).toMatchObject({
      id: "my-playlist",
      icon: "spotify",
      url: "https://open.spotify.com/playlist/abc",
    });
  });

  it("adds a section with a title and a layout", async () => {
    withRow();
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Add a section" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Title/), "My tech setup");
    await user.click(within(dialog).getByRole("combobox", { name: /Layout/ }));
    await user.click(screen.getByRole("option", { name: "Cards" }));
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(saveLinksPage).not.toHaveBeenCalled();
    await user.click(saveButton());
    const sections = savedPage().sections;
    expect(sections[sections.length - 1]).toEqual({
      id: "my-tech-setup",
      kind: "section",
      title: "My tech setup",
      visible: true,
      layout: "cards",
      items: [],
    });
  });

  it("lists only visible items for the big dark card", async () => {
    withRow();
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show GitHub" }));
    await user.click(screen.getByRole("combobox", { name: /Big dark card/ }));
    expect(screen.queryByRole("option", { name: /GitHub/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /LinkedIn/ }));
    await user.click(saveButton());
    expect(savedPage().featuredId).toBe("linkedin");
  });

  it("deletes a section she added, with its items and the featured card", async () => {
    withSetup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Delete section My tech setup" }));
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "My tech setup" })).not.toBeInTheDocument(),
    );
    await user.click(saveButton());
    expect(savedPage().sections.map((s) => s.id)).not.toContain("setup");
    expect(savedPage().featuredId).toBeNull();
    confirmSpy.mockRestore();
  });

  it("keeps the section when she cancels", async () => {
    withSetup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = renderTab();
    await user.click(await screen.findByRole("button", { name: "Delete section My tech setup" }));
    expect(screen.getByRole("region", { name: "My tech setup" })).toBeInTheDocument();
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    confirmSpy.mockRestore();
  });

  it("offers no delete for Socials or the built-in blocks", async () => {
    withRow();
    renderTab();
    await screen.findByRole("region", { name: "Socials" });
    for (const name of ["Socials", "Send me a message", "Latest on my blog", "My website"]) {
      expect(screen.queryByRole("button", { name: `Delete section ${name}` })).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Delete section More" })).toBeInTheDocument();
  });

  it("sends the version from the last save with the next one", async () => {
    withRow();
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    await user.click(saveButton());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await user.click(screen.getByRole("switch", { name: "Show Kind words" }));
    await user.click(saveButton());
    await waitFor(() => expect(saveLinksPage).toHaveBeenCalledTimes(2));
    expect(vi.mocked(saveLinksPage).mock.calls[1][2]).toBe("etag-2");
  });

  it("reloads the saved page when another one was created meanwhile", async () => {
    noRow();
    vi.mocked(saveLinksPage).mockRejectedValue(
      Object.assign(new Error("The links page already exists."), { status: 409 }),
    );
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    const newer = window.structuredClone(DEFAULT_LINKS_PAGE);
    newer.bio = "Saved elsewhere";
    withRow(newer);
    await user.click(saveButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Your links page was saved elsewhere. It's loaded now.",
      ),
    );
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(await screen.findByDisplayValue("Saved elsewhere")).toBeInTheDocument();
    expect(getAdminLinksPage).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Your page shows the starting links.")).not.toBeInTheDocument();
  });

  it("asks before the starting links replace unsaved changes", async () => {
    noRow();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    await user.click(screen.getByRole("button", { name: "Use the starting links" }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
    expect(saveLinksPage).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("holds Save and says so while a save is running", async () => {
    withRow();
    let finish: (v: { rowId: string; etag: string }) => void = () => {};
    vi.mocked(saveLinksPage).mockReturnValue(new Promise((r) => (finish = r)));
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    await user.click(saveButton());
    const busy = screen.getByRole("button", { name: /Saving/ });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    await user.click(busy);
    expect(saveLinksPage).toHaveBeenCalledTimes(1);
    finish({ rowId: "row1", etag: "etag-2" });
    await waitFor(() => expect(saveButton()).toHaveTextContent("Save changes"));
  });

  it("asks before leaving the tab with unsaved changes", async () => {
    withRow();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = renderTab();
    await user.click(await screen.findByRole("switch", { name: "Show Kind words" }));
    await user.click(screen.getByRole("link", { name: "Blog tab" }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith("Leave without saving?"));
    expect(screen.getByTestId("where")).toHaveTextContent("?tab=links");
    confirmSpy.mockReturnValue(true);
    await user.click(screen.getByRole("link", { name: "Blog tab" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("?tab=blog"));
    confirmSpy.mockRestore();
  });

  it("lets her leave freely with nothing unsaved", async () => {
    withRow();
    const confirmSpy = vi.spyOn(window, "confirm");
    const user = renderTab();
    await screen.findByRole("switch", { name: "Show Kind words" });
    await user.click(screen.getByRole("link", { name: "Blog tab" }));
    expect(screen.getByTestId("where")).toHaveTextContent("?tab=blog");
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
