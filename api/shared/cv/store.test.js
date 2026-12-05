// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { StorageSharedKeyCredential } = require("@azure/storage-blob");
const { archiveName, createBlobCvStore, createFakeCvStore, ArchiveExists } = require("./store.js");

function stubService(account = "oceaniccodermedia", { uploadError } = {}) {
  const calls = { ensured: [], uploads: [] };
  const service = {
    getContainerClient: (containerName) => ({
      containerName,
      createIfNotExists: async (options) => {
        calls.ensured.push({ containerName, options });
      },
      getBlockBlobClient: (blobName) => ({
        url: `https://${account}.blob.core.windows.net/${containerName}/${blobName}`,
        uploadData: async (data, options) => {
          if (uploadError) throw uploadError;
          calls.uploads.push({ containerName, blobName, data, options });
        },
        downloadToBuffer: async () => Buffer.from(`bytes-of-${blobName}`),
      }),
    }),
  };
  return { service, calls };
}

const credential = new StorageSharedKeyCredential(
  "oceaniccodermedia",
  Buffer.from("k".repeat(32)).toString("base64"),
);
const make = (opts = {}, env = {}) => {
  const stub = stubService("oceaniccodermedia", opts);
  const store = createBlobCvStore({
    service: stub.service,
    credential,
    account: "oceaniccodermedia",
    env,
  });
  return { store, calls: stub.calls };
};

describe("archiveName", () => {
  it("is the 4-digit version and the UTC date", () => {
    expect(archiveName(7, new Date("2026-12-05T10:00:00Z"))).toBe("v0007-20261205.pdf");
    expect(archiveName(7, new Date("2026-12-05T10:00:00Z"), "3fa9c1")).toBe(
      "v0007-20261205-3fa9c1.pdf",
    );
  });
});

const { containers } = require("./store.js");

describe("createBlobCvStore", () => {
  it("creates the public container for blobs only and the archive private", async () => {
    const { store, calls } = make();
    await store.ensure();
    expect(calls.ensured).toEqual([
      { containerName: "cv-public", options: { access: "blob" } },
      { containerName: "cv-archive", options: undefined },
    ]);
  });

  it("creates the containers once per instance", async () => {
    const { store, calls } = make();
    await store.ensure();
    await store.ensure();
    expect(calls.ensured).toHaveLength(2);
  });

  it("writes an archive once, as a PDF", async () => {
    const { store, calls } = make();
    await store.putArchive("v0001-20261205.pdf", Buffer.from("pdf"));
    expect(calls.uploads[0]).toMatchObject({
      containerName: "cv-archive",
      blobName: "v0001-20261205.pdf",
      options: {
        conditions: { ifNoneMatch: "*" },
        blobHTTPHeaders: { blobContentType: "application/pdf" },
      },
    });
  });

  it("reports an archive that already exists", async () => {
    const { store } = make({ uploadError: Object.assign(new Error("x"), { statusCode: 409 }) });
    await expect(store.putArchive("v0001-20261205.pdf", Buffer.from("p"))).rejects.toBeInstanceOf(
      ArchiveExists,
    );
  });

  it("writes the public file with its headers and version", async () => {
    const { store, calls } = make();
    await store.putLatest(Buffer.from("pdf"), 7);
    expect(calls.uploads[0]).toMatchObject({
      containerName: "cv-public",
      blobName: "illona-addae-cv.pdf",
      options: {
        blobHTTPHeaders: {
          blobContentType: "application/pdf",
          blobCacheControl: "public, max-age=300",
          blobContentDisposition: 'inline; filename="Illona-Addae-CV.pdf"',
        },
        metadata: { cvversion: "7" },
      },
    });
  });

  // Azure container names are 3 to 63 characters: "cv" is refused (OutOfRangeInput).
  it("uses container names Azure accepts by default", () => {
    const { latest, archive } = containers({});
    for (const name of [latest, archive]) expect(name).toMatch(/^[a-z0-9](?:-?[a-z0-9]){2,62}$/);
  });

  it("gives the public URL, following the container setting", () => {
    expect(make().store.latestUrl).toBe(
      "https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf",
    );
    expect(make({}, { CV_BLOB_CONTAINER: "cv-test" }).store.latestUrl).toBe(
      "https://oceaniccodermedia.blob.core.windows.net/cv-test/illona-addae-cv.pdf",
    );
  });

  it("reads an archive and gives a short read-only link to it", async () => {
    const { store } = make();
    expect((await store.readArchive("v0001-x.pdf")).toString()).toBe("bytes-of-v0001-x.pdf");
    const url = new URL(store.archiveUrl("v0001-x.pdf"));
    expect(url.pathname).toBe("/cv-archive/v0001-x.pdf");
    expect(url.searchParams.get("sp")).toBe("r");
    expect(url.searchParams.get("spr")).toBe("https");
    expect(url.searchParams.get("sig")).toBeTruthy();
  });
});

describe("createFakeCvStore", () => {
  it("keeps archives create-only and records the public file", async () => {
    const fake = createFakeCvStore();
    await fake.putArchive("v0001.pdf", Buffer.from("a"));
    await expect(fake.putArchive("v0001.pdf", Buffer.from("b"))).rejects.toBeInstanceOf(
      ArchiveExists,
    );
    await fake.putLatest(Buffer.from("a"), 1);
    expect(fake.latest).toEqual({ pdf: Buffer.from("a"), version: 1 });
    expect((await fake.readArchive("v0001.pdf")).toString()).toBe("a");
  });
});
