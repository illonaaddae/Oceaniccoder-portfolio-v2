/* global module, require, Buffer */
// The published CV on Blob storage: the public file everyone downloads, and
// a private archive of every version for history and rollback.
//
//   cv-public/illona-addae-cv.pdf  public read (single blobs, no listing),
//                                  overwritten on each publish, 5 minute cache
//   cv-archive/v0007-20261205-3fa9c1.pdf  private, written once, never changed

const {
  BlobSASPermissions,
  SASProtocol,
  generateBlobSASQueryParameters,
} = require("@azure/storage-blob");

const LATEST_NAME = "illona-addae-cv.pdf";
const LATEST_HEADERS = {
  blobContentType: "application/pdf",
  blobCacheControl: "public, max-age=300",
  blobContentDisposition: 'inline; filename="Illona-Addae-CV.pdf"',
};

/** An archive name that is already taken: another publish got there first. */
class ArchiveExists extends Error {}

/**
 * `v0007-20261205-3fa9c1.pdf`: the version, the UTC day it was published and
 * a tag unique to the attempt, so an attempt that lost its pointer swap never
 * leaves a name a later attempt needs.
 */
function archiveName(version, now, tag) {
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `v${String(version).padStart(4, "0")}-${day}${tag ? `-${tag}` : ""}.pdf`;
}

// Azure container names are 3 to 63 lowercase letters, digits and hyphens.
function containers(env) {
  return {
    latest: env.CV_BLOB_CONTAINER || "cv-public",
    archive: env.CV_ARCHIVE_CONTAINER || "cv-archive",
  };
}

/**
 * The real store. `service`, `credential` and `account` default to the media
 * storage account (AZURE_STORAGE_ACCOUNT / AZURE_STORAGE_KEY).
 */
function createBlobCvStore({ service, credential, account, env = process.env } = {}) {
  if (!service) ({ service, credential, account } = require("../media").getBlobService());
  const names = containers(env);
  const latest = service.getContainerClient(names.latest);
  const archive = service.getContainerClient(names.archive);
  // Once per instance: the containers stay once made. A failure tries again.
  let ensured = null;
  return {
    latestUrl: latest.getBlockBlobClient(LATEST_NAME).url,
    ensure() {
      ensured ??= Promise.all([
        latest.createIfNotExists({ access: "blob" }),
        archive.createIfNotExists(),
      ]).catch((err) => {
        ensured = null;
        throw err;
      });
      return ensured;
    },
    async putArchive(name, pdf) {
      try {
        await archive.getBlockBlobClient(name).uploadData(pdf, {
          conditions: { ifNoneMatch: "*" },
          blobHTTPHeaders: { blobContentType: "application/pdf" },
        });
      } catch (err) {
        if (err?.statusCode === 409 || err?.code === "BlobAlreadyExists")
          throw new ArchiveExists(name);
        throw err;
      }
    },
    readArchive: (name) => archive.getBlockBlobClient(name).downloadToBuffer(),
    async putLatest(pdf, version) {
      await latest.getBlockBlobClient(LATEST_NAME).uploadData(pdf, {
        blobHTTPHeaders: LATEST_HEADERS,
        metadata: { cvversion: String(version) },
      });
    },
    /** A read-only link to one archived version, for the owner. */
    archiveUrl(name, minutes = 10) {
      const blob = archive.getBlockBlobClient(name);
      const sas = generateBlobSASQueryParameters(
        {
          containerName: names.archive,
          blobName: name,
          permissions: BlobSASPermissions.parse("r"),
          protocol: SASProtocol.Https,
          startsOn: new Date(Date.now() - 60 * 1000),
          expiresOn: new Date(Date.now() + minutes * 60 * 1000),
        },
        credential,
      ).toString();
      return `${blob.url}?${sas}`;
    },
  };
}

/** An in-memory store with the same interface, for tests. */
function createFakeCvStore({ failLatest = false, failArchive = false } = {}) {
  const fake = {
    archive: new Map(),
    latest: null,
    failLatest,
    failArchive,
    latestUrl: "https://example.test/cv/illona-addae-cv.pdf",
    async ensure() {},
    async putArchive(name, pdf) {
      if (fake.failArchive) throw new Error("archive write failed");
      if (fake.archive.has(name)) throw new ArchiveExists(name);
      fake.archive.set(name, Buffer.from(pdf));
    },
    async readArchive(name) {
      if (!fake.archive.has(name)) throw new Error(`no archive ${name}`);
      return fake.archive.get(name);
    },
    async putLatest(pdf, version) {
      if (fake.failLatest) throw new Error("latest write failed");
      fake.latest = { pdf: Buffer.from(pdf), version };
    },
    archiveUrl: (name) => `https://example.test/cv-archive/${name}?sig=x`,
  };
  return fake;
}

module.exports = {
  containers,
  archiveName,
  createBlobCvStore,
  createFakeCvStore,
  ArchiveExists,
  LATEST_NAME,
};
