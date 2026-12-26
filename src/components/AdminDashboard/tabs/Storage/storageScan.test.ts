import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { manageList } from "@/services/api/dataApi";
import type { MediaFile } from "@/services/api/storage";
import {
  RECENT_MS,
  SCANNED_COLLECTIONS,
  SKIPPED_COLLECTIONS,
  collectAllUrls,
  markFiles,
  stringsIn,
} from "./storageScan";

vi.mock("@/services/api/dataApi", () => ({ manageList: vi.fn() }));
vi.mock("@/services/api/settings", () => ({
  readHeroImages: vi.fn(async () => ({})),
  readPlatformLogoOverrides: vi.fn(async () => ({})),
}));

const require = createRequire(import.meta.url);
const { isCollection } = require("../../../../../api/shared/adminData.js") as {
  isCollection: (name: string) => boolean;
};
const { CONTAINERS } = require("../../../../../api/shared/cosmos.js") as {
  CONTAINERS: Record<string, unknown>;
};

const NOW = Date.parse("2026-12-14T12:00:00Z");
const file = (fileId: string, createdAt = "2026-12-01T00:00:00Z"): MediaFile => ({
  fileId,
  name: `${fileId}.png`,
  url: `https://x.blob.core.windows.net/media/${fileId}/${fileId}.png`,
  size: 100,
  variantBytes: 50,
  contentType: "image/png",
  createdAt,
});

describe("SCANNED_COLLECTIONS", () => {
  it("covers every container the admin can read", () => {
    const readable = Object.keys(CONTAINERS).filter(isCollection).sort();
    const covered = [...SCANNED_COLLECTIONS.map((c) => c.id), ...SKIPPED_COLLECTIONS].sort();
    expect(covered).toEqual(readable);
  });
});

describe("stringsIn", () => {
  it("finds strings at any depth", () => {
    expect(
      stringsIn({ a: "x", b: ["y", { c: "z", d: 3, e: null }], f: { g: { h: "w" } } }),
    ).toEqual(["x", "y", "z", "w"]);
  });

  it("keeps anything nested past 20 levels as text", () => {
    let deep: unknown = { url: "media/abc/x.png" };
    for (let i = 0; i < 25; i++) deep = { next: deep };
    expect(stringsIn(deep).join()).toContain("media/abc/x.png");
  });
});

describe("markFiles", () => {
  it("marks a file in use wherever its id appears, nested or in prose", () => {
    const refs = new Map([
      ["Case studies", stringsIn({ sections: [{ body: "see aaa/one.png here" }] })],
      ["Site code", ["bbb"]],
    ]);
    const out = markFiles([file("aaa"), file("bbb"), file("ccc")], refs, NOW);
    expect(out.map((f) => [f.$id, f.isOrphan, f.usedIn])).toEqual([
      ["ccc", true, []],
      ["aaa", false, ["Case studies"]],
      ["bbb", false, ["Site code"]],
    ]);
    expect(out[0].sizeOriginal).toBe(150);
  });

  it("flags files uploaded in the last day, or at an unknown time, as recent", () => {
    const out = markFiles(
      [
        file("old"),
        file("new", new Date(NOW - RECENT_MS + 60_000).toISOString()),
        { ...file("unknown"), createdAt: undefined },
      ],
      new Map(),
      NOW,
    );
    expect(Object.fromEntries(out.map((f) => [f.$id, f.isRecent]))).toEqual({
      old: false,
      new: true,
      unknown: true,
    });
  });
});

describe("collectAllUrls", () => {
  it("counts the links page's header photo and item pictures as in use", async () => {
    const media = "https://oceaniccodermedia.blob.core.windows.net/media";
    const page = {
      version: 1,
      bio: "",
      featuredId: null,
      header: { style: "hero", photoUrl: `${media}/hdr111/me.webp` },
      sections: [
        {
          id: "setup",
          kind: "section",
          title: "My tech setup",
          visible: false,
          layout: "cards",
          items: [
            {
              id: "desk",
              title: "Desk",
              url: "https://x.com/desk",
              subtitle: "",
              imageUrl: `${media}/itm222/desk.webp`,
              size: "half",
              visible: false,
            },
          ],
        },
      ],
    };
    vi.mocked(manageList).mockImplementation(async (collection: string) => ({
      total: 1,
      documents:
        collection === "settings"
          ? [{ $id: "r1", key: "links_page", value: JSON.stringify(page) }]
          : [],
    }));
    const { refs, errors } = await collectAllUrls();
    expect(errors).toEqual([]);
    const out = markFiles([file("hdr111"), file("itm222"), file("gone333")], refs, NOW);
    expect(out.map((f) => [f.$id, f.isOrphan, f.usedIn])).toEqual([
      ["gone333", true, []],
      ["hdr111", false, ["Links page"]],
      ["itm222", false, ["Links page"]],
    ]);
  });
});
