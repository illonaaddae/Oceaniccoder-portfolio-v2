import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// The Functions host refuses any HTTP route that starts with "admin" or
// "runtime" (its own built-in routes): the function is never registered and
// every call answers 404. Unit tests call handlers directly and never see it.
const API = join(__dirname, "..");

describe("function routes", () => {
  const functions = readdirSync(API, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(API, d.name, "function.json")))
    .map((d) => d.name);

  it("finds the functions", () => {
    expect(functions.length).toBeGreaterThan(10);
  });

  it.each(functions)("%s avoids the host's reserved route prefixes", (name) => {
    const { bindings } = JSON.parse(readFileSync(join(API, name, "function.json"), "utf8"));
    for (const b of bindings.filter((x) => x.type === "httpTrigger")) {
      const route = (b.route || name).replace(/^\/+/, "").toLowerCase();
      expect(route.startsWith("admin") || route.startsWith("runtime"), route).toBe(false);
    }
  });
});
