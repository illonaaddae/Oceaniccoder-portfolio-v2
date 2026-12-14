import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MediaFile } from "@/services/api/storage";
import { ConfirmProvider } from "../ConfirmContext";
import { DashContext } from "../shell/DashContext";

const UPLOADED_LOGO = vi.hoisted(
  () => "https://oceaniccodermedia.blob.core.windows.net/media/logo-file/logo-file.png",
);
const manageList = vi.fn();
const readPlatformLogoOverrides = vi.fn();
const readHeroImages = vi.fn();
const setPlatformLogoUrl = vi.fn();
const listMediaFiles = vi.fn();
const deleteImage = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };

vi.mock("@/services/api/dataApi", () => ({
  manageList: (...a: unknown[]) => manageList(...a),
}));
vi.mock("@/services/api/storage", () => ({
  listMediaFiles: () => listMediaFiles(),
  deleteImage: (...a: unknown[]) => deleteImage(...a),
}));
vi.mock("@/services/api/settings", () => ({
  readPlatformLogoOverrides: () => readPlatformLogoOverrides(),
  readHeroImages: () => readHeroImages(),
  setPlatformLogoUrl: (...a: unknown[]) => setPlatformLogoUrl(...a),
}));
// Stands in for a finished upload: one click hands back the uploaded URL.
vi.mock("@/components/AdminDashboard/ImageUpload", () => ({
  ImageUpload: ({ onChange, label }: { onChange: (url: string) => void; label: string }) => (
    <button type="button" onClick={() => onChange(UPLOADED_LOGO)}>
      Upload {label}
    </button>
  ),
}));

import { StorageCleanupTab } from "./StorageCleanupTab";

const BASE = "https://oceaniccodermedia.blob.core.windows.net/media";
const media = (fileId: string): MediaFile => ({
  fileId,
  name: `${fileId}.png`,
  url: `${BASE}/${fileId}/${fileId}.png`,
  size: 1024,
  variantBytes: 0,
  contentType: "image/png",
});

// One live image (used by a project) and one file nothing points at.
const FILES = [media("live-file"), media("orphan-file")];
const PROJECT = { $id: "p1", image: `${BASE}/live-file/live-file.png` };
const BLOCKED = "Deleting is off because some collections could not be scanned.";

/** Rows per collection; a collection mapped to an Error fails its read. */
type Rows = Record<string, Record<string, unknown>[] | Error>;
function serveRows(rows: Rows) {
  manageList.mockImplementation(async (collection: string) => {
    const value = rows[collection] ?? [];
    if (value instanceof Error) throw value;
    return { total: value.length, documents: value };
  });
}

const tab = () => (
  <ConfirmProvider>
    <DashContext.Provider value={{ toast, refreshWaiting: vi.fn() }}>
      <StorageCleanupTab theme="dark" />
    </DashContext.Provider>
  </ConfirmProvider>
);

async function renderTab() {
  render(tab());
  await screen.findByText("orphan-file.png");
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A file's row: its name comes first in the button's name. */
const rowButton = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${escape(name)}`) });
/** A totals card's figure. */
const kpi = (label: string) =>
  screen.getByRole("group", { name: label }).querySelector(".ov-step-value")?.textContent;
const pill = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const scanAlert = () => screen.queryByRole("alert");
const names = (listName: string) => {
  const list = screen.queryByRole("list", { name: listName });
  if (!list) return [];
  return within(list)
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);
};
const drawer = () => screen.getByRole("dialog");
const drawerDelete = () => within(drawer()).getByRole("button", { name: "Delete file" });

/** Opens an orphan, reads whether its Delete works, and closes it again. */
async function canDelete(name: string) {
  await userEvent.click(rowButton(name));
  const on = drawerDelete().getAttribute("aria-disabled") !== "true";
  await userEvent.click(within(drawer()).getByRole("button", { name: "Close" }));
  return on;
}
async function deletableOrphans() {
  const out: string[] = [];
  for (const n of names("Orphaned files")) if (n && (await canDelete(n))) out.push(n);
  return out;
}
/** Opens the file and deletes it through the confirm. */
async function deleteThroughDrawer(name: string) {
  await userEvent.click(rowButton(name));
  await userEvent.click(drawerDelete());
  const dialog = await screen.findByRole("alertdialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete file" }));
}

beforeEach(() => {
  manageList.mockReset();
  readPlatformLogoOverrides.mockReset();
  readPlatformLogoOverrides.mockResolvedValue({});
  readHeroImages.mockReset();
  readHeroImages.mockResolvedValue({});
  setPlatformLogoUrl.mockReset();
  setPlatformLogoUrl.mockResolvedValue(undefined);
  deleteImage.mockReset();
  listMediaFiles.mockReset();
  listMediaFiles.mockResolvedValue(FILES);
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("StorageCleanupTab", () => {
  it("reads every collection through /api/manage", async () => {
    serveRows({ projects: [PROJECT] });
    await renderTab();

    expect(manageList).toHaveBeenCalledWith("projects");
    expect(manageList).toHaveBeenCalledWith("testimonials");
    // No limit: every row counts, or a file used by row 501 looks orphaned.
    for (const call of manageList.mock.calls) expect(call).toHaveLength(1);

    expect(kpi("Files")).toBe("2");
    expect(kpi("In use")).toBe("1");
    expect(kpi("Orphaned")).toBe("1");
    expect(kpi("Can free")).toBe("1.0 KB");
    expect(await deletableOrphans()).toEqual(["orphan-file.png"]);
    expect(scanAlert()).not.toBeInTheDocument();
  });

  describe("views", () => {
    it("lists orphans first and switches between orphans, files in use and logos", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();

      expect(pill("Orphaned")).toHaveAttribute("aria-pressed", "true");
      expect(pill("Orphaned")).toHaveTextContent("1");
      expect(pill("In use")).toHaveTextContent("1");
      expect(names("Orphaned files")).toEqual(["orphan-file.png"]);

      await userEvent.click(pill("In use"));
      expect(pill("In use")).toHaveAttribute("aria-pressed", "true");
      expect(pill("Orphaned")).toHaveAttribute("aria-pressed", "false");
      expect(names("Files in use")).toEqual(["live-file.png"]);
      expect(screen.queryByRole("list", { name: "Orphaned files" })).not.toBeInTheDocument();

      await userEvent.click(pill("Logos"));
      expect(names("Platform logos")).toHaveLength(11);
      expect(screen.getByRole("button", { name: "Replace the AWS logo" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Upload the Udemy logo" })).toBeInTheDocument();
    });

    it("pages a long list", async () => {
      serveRows({});
      listMediaFiles.mockResolvedValue(
        Array.from({ length: 12 }, (_, i) => media(`orphan-${String(i).padStart(2, "0")}`)),
      );
      render(tab());
      await screen.findByText("orphan-00.png");

      expect(names("Orphaned files")).toHaveLength(10);
      await userEvent.click(screen.getByRole("button", { name: /next/i }));
      expect(names("Orphaned files")).toEqual(["orphan-10.png", "orphan-11.png"]);
    });

    it("says where a file in use is used", async () => {
      serveRows({ projects: [PROJECT] });
      readHeroImages.mockResolvedValue({ light: PROJECT.image, dark: "" });
      await renderTab();

      await userEvent.click(pill("In use"));
      expect(screen.getByText("Used in Projects, Hero images")).toBeInTheDocument();

      await userEvent.click(rowButton("live-file.png"));
      expect(within(drawer()).getByText("Projects, Hero images")).toBeInTheDocument();
      // A file in use has nothing to delete.
      expect(
        within(drawer()).queryByRole("button", { name: "Delete file" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("deleting an orphan", () => {
    it("deletes it after confirmation when every collection was read", async () => {
      serveRows({ projects: [PROJECT] });
      deleteImage.mockResolvedValue(undefined);
      await renderTab();

      await deleteThroughDrawer("orphan-file.png");

      expect(deleteImage).toHaveBeenCalledWith("orphan-file");
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Deleted orphan-file.png."));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText("orphan-file.png")).not.toBeInTheDocument();
      expect(kpi("Orphaned")).toBe("0");
    });

    it("keeps the file when the confirm is cancelled", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();

      await userEvent.click(rowButton("orphan-file.png"));
      await userEvent.click(drawerDelete());
      const dialog = await screen.findByRole("alertdialog");
      await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

      expect(deleteImage).not.toHaveBeenCalled();
      expect(drawer()).toBeInTheDocument();
    });

    it("keeps the file and says why when the delete fails", async () => {
      serveRows({ projects: [PROJECT] });
      deleteImage.mockRejectedValue(new Error("Blob delete failed"));
      await renderTab();

      await deleteThroughDrawer("orphan-file.png");

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Couldn't delete orphan-file.png. Blob delete failed",
        ),
      );
      expect(kpi("Orphaned")).toBe("1");
      expect(drawer()).toBeInTheDocument();
    });

    it("blocks delete when a collection can't be read", async () => {
      // The project row that uses live-file can't be read, so live-file looks orphaned.
      serveRows({ projects: new Error("Forbidden") });
      await renderTab();

      const alert = scanAlert();
      expect(alert).toBeInTheDocument();
      expect(within(alert as HTMLElement).getByText(/deleting is turned off/i)).toBeInTheDocument();
      expect(within(alert as HTMLElement).getByText(/projects: Forbidden/)).toBeInTheDocument();

      expect(names("Orphaned files")).toHaveLength(2);
      await userEvent.click(rowButton("live-file.png"));
      expect(drawerDelete()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(drawerDelete());
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(deleteImage).not.toHaveBeenCalled();
      await userEvent.click(within(drawer()).getByRole("button", { name: "Close" }));
      expect(await deletableOrphans()).toEqual([]);
    });
  });

  describe("platform logo overrides", () => {
    const LOGO = media("logo-file");
    const logoSrc = async (platform: string) => {
      await userEvent.click(pill("Logos"));
      const list = screen.getByRole("list", { name: "Platform logos" });
      return within(list).getByText(platform).closest("li")?.querySelector("img")?.src;
    };

    it("counts an override's file as in use even when the overrides load last", async () => {
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockResolvedValue([...FILES, LOGO]);
      // Resolves after the collections and the media list.
      readPlatformLogoOverrides.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ AWS: LOGO.url }), 20)),
      );
      await renderTab();

      expect(kpi("In use")).toBe("2");
      expect(names("Orphaned files")).toEqual(["orphan-file.png"]);
      expect(await logoSrc("AWS")).toBe(LOGO.url);
      expect(screen.getByText("Custom logo")).toBeInTheDocument();
    });

    it("keeps the bundled logo in use when an override is empty", async () => {
      const bundledAws = {
        ...media("6a08dac800096013ea70"),
        url: `${BASE}/6a08dac800096013ea70/pinclipart-com-welders-clipart-1637044.webp`,
      };
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockResolvedValue([...FILES, bundledAws]);
      readPlatformLogoOverrides.mockResolvedValue({ AWS: "" });
      await renderTab();

      expect(kpi("In use")).toBe("2");
      expect(names("Orphaned files")).toEqual(["orphan-file.png"]);
      expect(await logoSrc("AWS")).toBe(bundledAws.url);
    });

    it("saves a new logo only once Save is pressed", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();

      await userEvent.click(pill("Logos"));
      await userEvent.click(screen.getByRole("button", { name: "Replace the AWS logo" }));
      const save = within(drawer()).getByRole("button", { name: "Save logo" });
      expect(save).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(save);
      expect(setPlatformLogoUrl).not.toHaveBeenCalled();

      await userEvent.click(within(drawer()).getByRole("button", { name: "Upload Logo" }));
      expect(setPlatformLogoUrl).not.toHaveBeenCalled();
      await userEvent.click(within(drawer()).getByRole("button", { name: "Save logo" }));

      expect(setPlatformLogoUrl).toHaveBeenCalledWith("AWS", UPLOADED_LOGO);
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("AWS logo updated."));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("keeps the drawer open and says why when a logo can't be saved", async () => {
      serveRows({ projects: [PROJECT] });
      setPlatformLogoUrl.mockRejectedValue(new Error("Forbidden"));
      await renderTab();

      await userEvent.click(pill("Logos"));
      await userEvent.click(screen.getByRole("button", { name: "Replace the AWS logo" }));
      await userEvent.click(within(drawer()).getByRole("button", { name: "Upload Logo" }));
      await userEvent.click(within(drawer()).getByRole("button", { name: "Save logo" }));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("Couldn't save the AWS logo. Forbidden"),
      );
      expect(drawer()).toBeInTheDocument();
    });

    it("keeps a replaced logo in use when an older scan finishes last", async () => {
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockResolvedValue([...FILES, LOGO]);
      // The scan on mount reads the overrides from before the replacement and
      // is held until the scan the replacement starts has finished.
      let finishFirstRead: (overrides: Record<string, string>) => void = () => {};
      readPlatformLogoOverrides
        .mockImplementationOnce(() => new Promise((resolve) => (finishFirstRead = resolve)))
        .mockResolvedValue({ AWS: LOGO.url });
      render(tab());

      await userEvent.click(pill("Logos"));
      await userEvent.click(screen.getByRole("button", { name: "Replace the AWS logo" }));
      await userEvent.click(within(drawer()).getByRole("button", { name: "Upload Logo" }));
      await userEvent.click(within(drawer()).getByRole("button", { name: "Save logo" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("AWS logo updated."));
      await waitFor(() => expect(kpi("In use")).toBe("2"));

      await act(async () => {
        finishFirstRead({});
        // One macrotask lets the older scan's whole promise chain settle.
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(kpi("In use")).toBe("2");
      expect(kpi("Orphaned")).toBe("1");
    });

    it("blocks delete when the overrides can't be read", async () => {
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockResolvedValue([...FILES, LOGO]);
      readPlatformLogoOverrides.mockRejectedValue(new Error("Unauthorized"));
      await renderTab();

      expect(
        within(scanAlert() as HTMLElement).getByText(/platform logos: Unauthorized/),
      ).toBeInTheDocument();
      expect(names("Orphaned files")).toHaveLength(2);
      expect(await deletableOrphans()).toEqual([]);
    });
  });

  it("lists no files from the earlier scan after a refresh fails", async () => {
    serveRows({ projects: [PROJECT] });
    await renderTab();
    expect(kpi("In use")).toBe("1");

    listMediaFiles.mockRejectedValue(new Error("Media list failed"));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText(/Media list failed/);

    expect(screen.queryByText("orphan-file.png")).not.toBeInTheDocument();
    await userEvent.click(pill("In use"));
    expect(screen.queryByText("live-file.png")).not.toBeInTheDocument();
    // No totals from a scan that didn't finish.
    expect(screen.queryByRole("group", { name: "Files" })).not.toBeInTheDocument();
    expect(screen.getByText("No scan results.")).toBeInTheDocument();
  });

  it("shows no deletable files when a refresh can't list the media after a failed scan", async () => {
    // Scan 1: projects fails, so live-file is listed as an orphan with delete off.
    serveRows({ projects: new Error("Forbidden") });
    await renderTab();
    expect(await deletableOrphans()).toEqual([]);

    // Scan 2: every collection reads, but the media list fails.
    serveRows({ projects: [PROJECT] });
    listMediaFiles.mockRejectedValue(new Error("Media list failed"));
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    // Announced once, by the error alert; the scan warning has been cleared.
    await screen.findByText(/Media list failed/);
    expect(screen.getByRole("alert")).toHaveTextContent("Media list failed");
    expect(screen.getByText(/scan did not finish/i)).not.toHaveAttribute("aria-live");

    expect(screen.queryByText("live-file.png")).not.toBeInTheDocument();
    expect(names("Orphaned files")).toEqual([]);
  });

  it("counts an image the site's code uses as in use", async () => {
    // IMAGES.profile, the default hero and sidebar photo; no row points at it.
    const profile = media("69444ceb001c1eda1331");
    serveRows({ projects: [PROJECT] });
    listMediaFiles.mockResolvedValue([...FILES, profile]);
    await renderTab();

    expect(kpi("In use")).toBe("2");
    expect(names("Orphaned files")).toEqual(["orphan-file.png"]);
    await userEvent.click(pill("In use"));
    expect(screen.getByText("Used in Site code")).toBeInTheDocument();
  });

  describe("accessibility", () => {
    it("names each row after its file and opens its details", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();

      const row = rowButton("orphan-file.png");
      expect(row).toHaveAttribute("aria-haspopup", "dialog");
      await userEvent.click(row);
      expect(drawer()).toHaveAccessibleName("orphan-file.png");
      expect(drawerDelete()).not.toHaveAttribute("aria-disabled");
    });

    it("gives a blocked delete button its reason", async () => {
      serveRows({ projects: new Error("Forbidden") });
      await renderTab();

      for (const name of names("Orphaned files")) {
        await userEvent.click(rowButton(name as string));
        expect(drawerDelete()).toHaveAccessibleDescription(BLOCKED);
        expect(within(drawer()).getByText(BLOCKED)).toBeInTheDocument();
        await userEvent.click(within(drawer()).getByRole("button", { name: "Close" }));
      }
    });

    it("announces the scan in a status region", async () => {
      serveRows({ projects: [PROJECT] });
      let finishList: (files: MediaFile[]) => void = () => {};
      listMediaFiles.mockImplementationOnce(() => new Promise((resolve) => (finishList = resolve)));
      render(tab());

      expect(await screen.findByRole("status")).toHaveTextContent("Scanning…");
      await act(async () => finishList(FILES));
      expect(screen.getByRole("status")).toHaveTextContent("Scan finished: 1 orphaned file");
    });

    it("keeps the finished count as scanned after a delete", async () => {
      serveRows({ projects: [PROJECT] });
      deleteImage.mockResolvedValue(undefined);
      await renderTab();

      await deleteThroughDrawer("orphan-file.png");
      await waitFor(() => expect(toast.success).toHaveBeenCalled());

      // A changing count would be announced again as if a new scan finished.
      expect(screen.getByRole("status")).toHaveTextContent("Scan finished: 1 orphaned file");
    });

    it("announces each partial scan in the status region", async () => {
      serveRows({ projects: new Error("Forbidden") });
      await renderTab();

      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("Scan finished. 1 collection could not be read.");

      serveRows({ projects: new Error("Forbidden"), gallery: new Error("Forbidden") });
      await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
      await waitFor(() =>
        expect(status).toHaveTextContent("Scan finished. 2 collections could not be read."),
      );
    });

    it("keeps keyboard focus on Refresh while it scans and ignores repeat presses", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();
      let finishList: (files: MediaFile[]) => void = () => {};
      listMediaFiles.mockImplementation(() => new Promise((resolve) => (finishList = resolve)));

      const refresh = screen.getByRole("button", { name: "Refresh" });
      refresh.focus();
      await userEvent.keyboard("{Enter}");

      // Only the icon spins; the status region is what says "Scanning…".
      expect(refresh).toHaveAccessibleName("Refresh");
      expect(refresh).toHaveAttribute("aria-disabled", "true");
      expect(refresh).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      expect(listMediaFiles).toHaveBeenCalledTimes(2);

      await act(async () => finishList(FILES));
      expect(refresh).not.toHaveAttribute("aria-disabled");
      expect(refresh).toHaveFocus();
    });

    it("shows a scanning state in the header instead of zero counts", async () => {
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockImplementationOnce(() => new Promise(() => {}));
      render(tab());

      expect(screen.getByText("Scanning storage…")).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Files" })).not.toBeInTheDocument();
      expect(pill("Orphaned")).toHaveAccessibleName("Orphaned");
    });
  });

  describe("media referenced outside the plain URL fields", () => {
    const fileOnlyUsedBy = async (serve: () => void) => {
      serve();
      await renderTab();
      // live-file is used only by the source under test, never by a project.
      expect(kpi("In use")).toBe("1");
      expect(names("Orphaned files")).toEqual(["orphan-file.png"]);
      expect(await deletableOrphans()).toEqual(["orphan-file.png"]);
    };
    const LIVE_URL = PROJECT.image;

    it("counts a hero image as in use", async () => {
      await fileOnlyUsedBy(() => {
        serveRows({});
        readHeroImages.mockResolvedValue({ light: "", dark: LIVE_URL });
      });
    });

    it("blocks delete when the hero images can't be read", async () => {
      serveRows({ projects: [PROJECT] });
      readHeroImages.mockRejectedValue(new Error("hero_images setting is not an object of URLs"));
      await renderTab();

      expect(
        within(scanAlert() as HTMLElement).getByText(/hero images: hero_images setting/),
      ).toBeInTheDocument();
      expect(await deletableOrphans()).toEqual([]);
    });

    it.each([
      ["markdown inserted by the editor", `Intro\n![Image](${LIVE_URL})\nMore`],
      ["an HTML img tag", `<p><img src="${LIVE_URL}" alt="x"></p>`],
      ["a bare URL", `See ${LIVE_URL}.`],
      ["a relative path", "![Image](/media/live-file/live-file.png)"],
      ["an upper-case scheme", `![Image](${LIVE_URL.replace("https://", "HTTPS://")})`],
      ["a scheme-less URL", `![Image](${LIVE_URL.replace("https:", "")})`],
    ])("counts an image in a blog post body as in use: %s", async (_name, content) => {
      await fileOnlyUsedBy(() => serveRows({ blog_posts: [{ $id: "b1", content }] }));
    });

    it("counts a project's demo video as in use", async () => {
      await fileOnlyUsedBy(() =>
        serveRows({ project_videos: [{ $id: "v1", projectId: "p1", demoVideoUrl: LIVE_URL }] }),
      );
    });

    it.each(["blog_posts", "project_videos"])(
      "blocks delete when %s can't be read",
      async (collection) => {
        serveRows({ projects: [PROJECT], [collection]: new Error("Forbidden") });
        await renderTab();

        expect(
          within(scanAlert() as HTMLElement).getByText(`${collection}: Forbidden`, {
            exact: false,
          }),
        ).toBeInTheDocument();
        expect(await deletableOrphans()).toEqual([]);
      },
    );
  });
  describe("clean up", () => {
    const OLD = "2026-01-01T00:00:00Z";
    const aged = (fileId: string): MediaFile => ({ ...media(fileId), createdAt: OLD });
    const cleanButton = () => screen.queryByRole("button", { name: /^Clean up/ });
    async function confirmCleanUp(label: string) {
      await userEvent.click(cleanButton() as HTMLElement);
      const dialog = await screen.findByRole("alertdialog");
      await userEvent.click(within(dialog).getByRole("button", { name: label }));
    }

    it("deletes every unused file older than a day in one go", async () => {
      serveRows({ projects: [PROJECT] });
      listMediaFiles.mockResolvedValue([
        aged("live-file"),
        aged("orphan-file"),
        aged("orphan-two"),
        media("fresh-orphan"), // no upload time: kept
      ]);
      deleteImage.mockResolvedValue(undefined);
      await renderTab();

      expect(cleanButton()).toHaveTextContent("Clean up 2 files");
      await confirmCleanUp("Delete 2 files");

      await waitFor(() => expect(deleteImage).toHaveBeenCalledTimes(2));
      expect(deleteImage.mock.calls.map((c) => c[0]).sort()).toEqual(["orphan-file", "orphan-two"]);
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("Freed 2.0 KB: 2 files deleted."),
      );
    });

    it("says in the confirm that new uploads stay", async () => {
      serveRows({});
      listMediaFiles.mockResolvedValue([aged("orphan-file"), media("fresh-orphan")]);
      await renderTab();

      await userEvent.click(cleanButton() as HTMLElement);
      const dialog = await screen.findByRole("alertdialog");
      expect(
        within(dialog).getByText(
          /1 newer file, uploaded in the last day or at an unknown time, stays/,
        ),
      ).toBeInTheDocument();
    });

    it("checks again before deleting and keeps a file that is in use now", async () => {
      serveRows({});
      listMediaFiles.mockResolvedValue([aged("orphan-file"), aged("orphan-two")]);
      deleteImage.mockResolvedValue(undefined);
      await renderTab();
      expect(cleanButton()).toHaveTextContent("Clean up 2 files");

      // A project starts using orphan-two while the list is on screen.
      serveRows({ projects: [{ $id: "p9", image: `${BASE}/orphan-two/orphan-two.png` }] });
      await confirmCleanUp("Delete 2 files");

      await waitFor(() => expect(toast.success).toHaveBeenCalled());
      expect(deleteImage.mock.calls).toEqual([["orphan-file"]]);
    });

    it("deletes nothing when the check before deleting can't read a collection", async () => {
      serveRows({});
      listMediaFiles.mockResolvedValue([aged("orphan-file")]);
      await renderTab();

      serveRows({ blog_posts: new Error("Forbidden") });
      await confirmCleanUp("Delete 1 file");

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Some collections couldn't be read, so nothing was deleted. Try again.",
        ),
      );
      expect(deleteImage).not.toHaveBeenCalled();
    });

    it("reports files it couldn't delete", async () => {
      serveRows({});
      listMediaFiles.mockResolvedValue([aged("orphan-file"), aged("orphan-two")]);
      deleteImage.mockImplementation(async (id: string) => {
        if (id === "orphan-two") throw new Error("busy");
      });
      await renderTab();
      await confirmCleanUp("Delete 2 files");

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Deleted 1 file. 1 file couldn't be deleted. Try again.",
        ),
      );
    });

    it("is off while a collection can't be read, and hidden with nothing to clean", async () => {
      serveRows({ blog_posts: new Error("Forbidden") });
      listMediaFiles.mockResolvedValue([aged("orphan-file")]);
      await renderTab();
      expect(cleanButton()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(cleanButton() as HTMLElement);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("keeps a file an unsaved form draft holds", async () => {
      sessionStorage.setItem(
        "draft:project",
        JSON.stringify({ image: `${BASE}/orphan-two/x.png` }),
      );
      try {
        serveRows({});
        listMediaFiles.mockResolvedValue([aged("orphan-file"), aged("orphan-two")]);
        await renderTab();
        expect(cleanButton()).toHaveTextContent("Clean up 1 file");
        await userEvent.click(pill("In use"));
        expect(screen.getByText("Used in Unsaved forms")).toBeInTheDocument();
      } finally {
        sessionStorage.clear();
      }
    });

    it("is hidden when the only unused files are new", async () => {
      serveRows({ projects: [PROJECT] });
      await renderTab();
      expect(cleanButton()).not.toBeInTheDocument();
    });
  });
});
