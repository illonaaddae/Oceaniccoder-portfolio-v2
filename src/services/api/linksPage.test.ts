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
const row = { $id: "row1", key: "links_page", value: JSON.stringify(page) };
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

  it("gives the starting content when the read fails", async () => {
    vi.mocked(listRows).mockRejectedValue(new Error("down"));
    await expect(getPublicLinksPage()).resolves.toEqual(DEFAULT_LINKS_PAGE);
  });
});

describe("getAdminLinksPage", () => {
  it("returns the row id and page", async () => {
    vi.mocked(manageList).mockResolvedValue(found);
    await expect(getAdminLinksPage()).resolves.toEqual({ rowId: "row1", page });
    expect(manageList).toHaveBeenCalledWith("settings", query);
  });

  it("returns no row id when nothing is saved", async () => {
    vi.mocked(manageList).mockResolvedValue(none);
    await expect(getAdminLinksPage()).resolves.toEqual({ rowId: null, page: DEFAULT_LINKS_PAGE });
  });

  it("rejects when the read fails, so a save can't overwrite blindly", async () => {
    vi.mocked(manageList).mockRejectedValue(new Error("down"));
    await expect(getAdminLinksPage()).rejects.toThrow("down");
  });
});

describe("saveLinksPage", () => {
  it("creates the row the first time", async () => {
    vi.mocked(manageCreate).mockResolvedValue(row);
    await expect(saveLinksPage(null, page)).resolves.toBe("row1");
    expect(manageCreate).toHaveBeenCalledWith("settings", {
      key: "links_page",
      value: JSON.stringify(page),
    });
  });

  it("updates the row after that", async () => {
    vi.mocked(manageUpdate).mockResolvedValue(row);
    await expect(saveLinksPage("row1", page)).resolves.toBe("row1");
    expect(manageUpdate).toHaveBeenCalledWith("settings", "row1", {
      value: JSON.stringify(page),
    });
    expect(manageCreate).not.toHaveBeenCalled();
  });
});
