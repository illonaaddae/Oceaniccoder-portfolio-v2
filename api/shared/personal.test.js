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
