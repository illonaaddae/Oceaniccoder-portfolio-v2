// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// personal.js takes createClient from ./cosmos when it loads, so swap it in
// require's cache and load a fresh copy of personal.js for each test.
function loadWith(createIfNotExists) {
  const cosmos = require("./cosmos");
  const database = vi.fn(() => ({ containers: { createIfNotExists } }));
  vi.spyOn(cosmos, "createClient").mockReturnValue({ database });
  delete require.cache[require.resolve("./personal")];
  return { personal: require("./personal"), database };
}

beforeEach(() => vi.restoreAllMocks());

describe("getPersonalContainer", () => {
  it("creates the container once in the personal database, partitioned on /scope", async () => {
    const container = { id: "cv" };
    const create = vi.fn(async () => ({ container }));
    const { personal, database } = loadWith(create);
    const [a, b] = await Promise.all([
      personal.getPersonalContainer("cv"),
      personal.getPersonalContainer("cv"),
    ]);
    expect(a).toBe(container);
    expect(b).toBe(container);
    expect(create).toHaveBeenCalledTimes(1);
    expect(database).toHaveBeenCalledWith("personal");
    expect(create).toHaveBeenCalledWith({ id: "cv", partitionKey: { paths: ["/scope"] } });
  });

  it("tries again on the next call after a failed create, instead of keeping the failure", async () => {
    const container = { id: "cv" };
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("Cosmos busy"))
      .mockResolvedValueOnce({ container });
    const { personal } = loadWith(create);
    await expect(personal.getPersonalContainer("cv")).rejects.toThrow("Cosmos busy");
    await expect(personal.getPersonalContainer("cv")).resolves.toBe(container);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("keeps each container apart", async () => {
    const create = vi.fn(async ({ id }) => ({ container: { id } }));
    const { personal } = loadWith(create);
    expect((await personal.getPersonalContainer("cv")).id).toBe("cv");
    expect((await personal.getPersonalContainer("finance")).id).toBe("finance");
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe("createPersonalRepo swap", () => {
  const { createPersonalRepo, STALE } = require("./personal");
  function repoWith({ replace = vi.fn(async () => ({})), create = vi.fn(async () => ({})) } = {}) {
    const container = { item: vi.fn(() => ({ replace })), items: { create } };
    const repo = createPersonalRepo({ versionId: "v", label: "test", container: () => container });
    return { repo, replace, create };
  }

  it("replaces on the record's own etag", async () => {
    const { repo, replace } = repoWith();
    await repo.swap({ id: "c", count: 2 }, '"e1"');
    expect(replace).toHaveBeenCalledWith(
      { id: "c", count: 2 },
      { accessCondition: { type: "IfMatch", condition: '"e1"' } },
    );
  });

  it("creates when there is no etag", async () => {
    const { repo, create } = repoWith();
    await repo.swap({ id: "c", count: 1 }, null);
    expect(create).toHaveBeenCalledWith({ id: "c", count: 1 });
  });

  it.each([412, 409])("turns a %i into STALE", async (code) => {
    const fail = vi.fn(async () => {
      throw Object.assign(new Error("x"), { code });
    });
    const { repo } = repoWith({ replace: fail, create: fail });
    await expect(repo.swap({ id: "c" }, '"e1"')).rejects.toBe(STALE);
    await expect(repo.swap({ id: "c" }, null)).rejects.toBe(STALE);
  });
});

describe("createPersonalRepo readOne", () => {
  const { createPersonalRepo } = require("./personal");
  const repoReading = (read) =>
    createPersonalRepo({
      versionId: "v",
      label: "test",
      container: () => ({ item: vi.fn(() => ({ read })) }),
    });

  it("returns the record without Cosmos fields, with its etag", async () => {
    const repo = repoReading(async () => ({
      resource: { id: "c", count: 2, _etag: '"e1"', _rid: "r", _ts: 1 },
    }));
    expect(await repo.readOne("c")).toEqual({ doc: { id: "c", count: 2 }, etag: '"e1"' });
  });

  it("returns null for a missing record, thrown or not", async () => {
    expect(await repoReading(async () => ({ resource: undefined })).readOne("c")).toBeNull();
    const thrown = repoReading(async () => {
      throw Object.assign(new Error("nf"), { code: 404 });
    });
    expect(await thrown.readOne("c")).toBeNull();
  });

  it("rethrows other errors", async () => {
    const err = Object.assign(new Error("busy"), { code: 429 });
    await expect(
      repoReading(async () => {
        throw err;
      }).readOne("c"),
    ).rejects.toBe(err);
  });
});
