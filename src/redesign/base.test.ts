import { describe, expect, it } from "vitest";
import { SITE, sitePath } from "./base";

describe("sitePath", () => {
  it("is the home page with nothing after the base", () => {
    expect(SITE).toBe("");
    expect(sitePath()).toBe("/");
    expect(sitePath("")).toBe("/");
    expect(sitePath("/")).toBe("/");
  });

  it("puts a page under the site root, with or without a leading slash", () => {
    expect(sitePath("projects")).toBe("/projects");
    expect(sitePath("/projects/west-africa-wander")).toBe("/projects/west-africa-wander");
    expect(sitePath("blog/a-post")).toBe("/blog/a-post");
  });
});
