import { describe, it, expect, vi, beforeEach } from "vitest";
import { listRows, manageCreate, manageList, manageUpdate } from "./dataApi";
import { getAdminLinksPage, getPublicLinksPage, saveLinksPage } from "./linksPage";
import { DEFAULT_LINKS_PAGE } from "../../redesign/links/model";

vi.mock("./dataApi", () => ({
  listRows: vi.fn(),
  manageList: vi.fn(),
  manageCreate: vi.fn(),
  manageUpdate: vi.fn(),
}));

const page = { ...DEFAULT_LINKS_PAGE, bio: "Saved bio" };
const row = { $id: "row1", $etag: "etag-1", key: "links_page", value: JSON.stringify(page) };
const found = { total: 1, documents: [row] };
const none = { total: 0, documents: [] };
const query = { where: { key: "links_page" } };

beforeEach(() => vi.resetAllMocks());

describe("getPublicLinksPage", () => {
  it("reads the settings row", async () => {
    vi.mocked(listRows).mockResolvedValue(found);
    await expect(getPublicLinksPage()).resolves.toEqual(page);
    expect(listRows).toHaveBeenCalledWith("settings", query);
  });

  it("gives the starting content with no row", async () => {
    vi.mocked(listRows).mockResolvedValue(none);
    await expect(getPublicLinksPage()).resolves.toEqual(DEFAULT_LINKS_PAGE);
  });

  it("gives the starting content when the server sends null", async () => {
    vi.mocked(listRows).mockResolvedValue({ total: 1, documents: [{ ...row, value: "null" }] });
    await expect(getPublicLinksPage()).resolves.toEqual(DEFAULT_LINKS_PAGE);
  });

  it("gives the starting content when the read fails", async () => {
    vi.mocked(listRows).mockRejectedValue(new Error("down"));
    await expect(getPublicLinksPage()).resolves.toEqual(DEFAULT_LINKS_PAGE);
  });
});

describe("getAdminLinksPage", () => {
  it("returns the row id and page", async () => {
    vi.mocked(manageList).mockResolvedValue(found);
    await expect(getAdminLinksPage()).resolves.toEqual({ rowId: "row1", etag: "etag-1", page });
    expect(manageList).toHaveBeenCalledWith("settings", query);
  });

  it("returns no row id when nothing is saved", async () => {
    vi.mocked(manageList).mockResolvedValue(none);
    await expect(getAdminLinksPage()).resolves.toEqual({
      rowId: null,
      etag: null,
      page: DEFAULT_LINKS_PAGE,
    });
  });

  it.each([
    ["text that isn't JSON", "{not json"],
    ["a page of another version", JSON.stringify({ version: 2, sections: [] })],
    ["a page without sections", JSON.stringify({ version: 1, bio: "x" })],
    ["an empty value", ""],
  ])("rejects a saved row holding %s, so a save never replaces it", async (_, value) => {
    vi.mocked(manageList).mockResolvedValue({ total: 1, documents: [{ ...row, value }] });
    await expect(getAdminLinksPage()).rejects.toThrow("Your saved links page couldn't be read.");
  });

  it("gives a copy of the starting content, never the shared object", async () => {
    vi.mocked(manageList).mockResolvedValue(none);
    const { page: read } = await getAdminLinksPage();
    expect(read).not.toBe(DEFAULT_LINKS_PAGE);
    expect(read.sections[0]).not.toBe(DEFAULT_LINKS_PAGE.sections[0]);
  });

  it("rejects when the read fails, so a save can't overwrite blindly", async () => {
    vi.mocked(manageList).mockRejectedValue(new Error("down"));
    await expect(getAdminLinksPage()).rejects.toThrow("down");
  });
});

describe("saveLinksPage", () => {
  it("creates the row the first time", async () => {
    vi.mocked(manageCreate).mockResolvedValue(row);
    await expect(saveLinksPage(null, page)).resolves.toEqual({ rowId: "row1", etag: "etag-1" });
    expect(manageCreate).toHaveBeenCalledWith("settings", {
      key: "links_page",
      value: JSON.stringify(page),
    });
  });

  it("updates the row after that", async () => {
    vi.mocked(manageUpdate).mockResolvedValue(row);
    vi.mocked(manageUpdate).mockResolvedValue({ ...row, $etag: "etag-2" });
    await expect(saveLinksPage("row1", page, "etag-1")).resolves.toEqual({
      rowId: "row1",
      etag: "etag-2",
    });
    expect(manageUpdate).toHaveBeenCalledWith(
      "settings",
      "row1",
      { value: JSON.stringify(page) },
      undefined,
      { ifMatch: "etag-1" },
    );
    expect(manageCreate).not.toHaveBeenCalled();
  });
});
