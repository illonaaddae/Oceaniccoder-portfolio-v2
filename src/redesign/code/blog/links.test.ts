import { describe, expect, it } from "vitest";
import { bareLink, describeSource, resolveHref } from "./links";

describe("resolveHref", () => {
  it("keeps a safe href", () => {
    expect(resolveHref("https://a.dev/x", "A")).toBe("https://a.dev/x");
    expect(resolveHref("/new/code", "home")).toBe("/new/code");
    expect(resolveHref("mailto:hi@a.dev", "mail")).toBe("mailto:hi@a.dev");
  });

  it("uses the link text when the editor left the (url) placeholder", () => {
    expect(resolveHref("url", " https://techcrunch.com/2026/08/26/x/ ")).toBe(
      "https://techcrunch.com/2026/08/26/x/",
    );
  });

  it("drops unsafe hrefs and non-URL text", () => {
    expect(resolveHref("javascript:alert(1)", "click")).toBeUndefined();
    expect(resolveHref("url", "click here")).toBeUndefined();
    expect(resolveHref("url", "javascript:alert(1)")).toBeUndefined();
    expect(resolveHref(undefined, "")).toBeUndefined();
  });
});

describe("describeSource", () => {
  it("names the site and turns the slug into a title", () => {
    expect(
      describeSource("https://www.cnbc.com/2026/08/27/nvidia-hugging-face-acquisition.html"),
    ).toEqual({ host: "cnbc.com", title: "Nvidia hugging face acquisition" });
  });

  it("reads a trailing-slash slug", () => {
    expect(
      describeSource(
        "https://techcrunch.com/2026/08/26/nvidia-closes-in-on-hugging-face-acquisition/",
      ),
    ).toEqual({ host: "techcrunch.com", title: "Nvidia closes in on hugging face acquisition" });
  });

  it("falls back to the path when there is no readable slug", () => {
    expect(describeSource("https://news.ycombinator.com/item?id=49458161")).toEqual({
      host: "news.ycombinator.com",
      title: "/item?id=49458161",
    });
    expect(describeSource("https://example.com/")).toEqual({
      host: "example.com",
      title: "example.com",
    });
  });

  it("returns null for something that is not a web address", () => {
    expect(describeSource("not a url")).toBeNull();
    expect(describeSource("mailto:hi@a.dev")).toBeNull();
  });
});

describe("bareLink", () => {
  it("turns a link that shows its own address into a short action", () => {
    expect(
      bareLink(
        "https://ghana.generation.org/programs/aws-cloud-intensive/",
        "https://ghana.generation.org/programs/aws-cloud-intensive/",
      ),
    ).toEqual({
      label: "View on ghana.generation.org",
      accessibleName: "View Aws cloud intensive on ghana.generation.org (opens in a new tab)",
    });
  });

  it("drops www and names the site alone when the path has no title", () => {
    expect(
      bareLink("https://www.onemillioncoders.gov.gh/", "https://onemillioncoders.gov.gh/"),
    ).toEqual({
      label: "View on onemillioncoders.gov.gh",
      accessibleName: "View onemillioncoders.gov.gh (opens in a new tab)",
    });
  });

  it("leaves links written with real words alone", () => {
    expect(bareLink("https://zindi.world/competitions", "Zindi's competitions")).toBeNull();
  });

  it("ignores links inside the site", () => {
    expect(bareLink("/new/code/blog", "/new/code/blog")).toBeNull();
  });
});
