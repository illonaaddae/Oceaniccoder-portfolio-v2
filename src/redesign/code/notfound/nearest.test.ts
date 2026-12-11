import { describe, expect, it } from "vitest";
import { rankPlaces, requestedPath, similarity, type Place } from "./nearest";

const places: Place[] = [
  { to: "/new/code", label: "Home", kind: "Page", keys: ["home"] },
  { to: "/new/code/blog", label: "Blog", kind: "Page", keys: ["blog", "writing"] },
  { to: "/new/code/about", label: "About", kind: "Page", keys: ["about"] },
  {
    to: "/new/code/blog/nvidia-is-buying-hugging-face",
    label: "Nvidia is buying Hugging Face",
    kind: "Post",
    keys: ["nvidia-is-buying-hugging-face", "Nvidia is buying Hugging Face"],
  },
  {
    to: "/new/code/projects/gads",
    label: "GADS",
    kind: "Project",
    keys: ["gads", "GADS"],
  },
  {
    to: "/new/code/projects/west-africa-wander",
    label: "West Africa Wander",
    kind: "Project",
    keys: ["west-africa-wander", "West Africa Wander"],
  },
  { to: "/new/code/projects", label: "Projects", kind: "Page", keys: ["projects", "work"] },
];

describe("requestedPath", () => {
  it("strips the site base and slashes", () => {
    expect(requestedPath("/new/code/blgo/")).toBe("blgo");
    expect(requestedPath("/new/code")).toBe("");
    expect(requestedPath("/new/code/projects/gadz")).toBe("projects/gadz");
  });

  it("decodes escaped characters", () => {
    expect(requestedPath("/new/code/hugging%20face")).toBe("hugging face");
  });
});

describe("similarity", () => {
  it("is 1 for the same words in another case", () => {
    expect(similarity("About", "about")).toBe(1);
  });

  it("scores a one-letter typo close to 1", () => {
    expect(similarity("blgo", "blog")).toBeGreaterThan(0.45);
  });

  it("scores unrelated words low", () => {
    expect(similarity("zzzz", "about")).toBeLessThan(0.2);
  });
});

describe("rankPlaces", () => {
  it("puts the typo's target first", () => {
    expect(rankPlaces("blgo", places)[0].place.label).toBe("Blog");
  });

  it("finds a post from a few words of its slug", () => {
    expect(rankPlaces("blog/hugging-face", places)[0].place.kind).toBe("Post");
  });

  it("prefers projects when the path is under projects/", () => {
    expect(rankPlaces("projects/gadz", places)[0].place.label).toBe("GADS");
  });

  it("returns at most the limit, best first", () => {
    const ranked = rankPlaces("about", places, 3);
    expect(ranked).toHaveLength(3);
    expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[1].score);
  });

  it("still offers the main pages when nothing matches", () => {
    const ranked = rankPlaces("qqqqqq", places, 3);
    expect(ranked.map((r) => r.place.kind)).toEqual(["Page", "Page", "Page"]);
  });

  it("offers the main pages for an empty path", () => {
    expect(rankPlaces("", places, 2)[0].place.kind).toBe("Page");
  });

  it("does not promote a weak project just because the path is under projects/", () => {
    const ranked = rankPlaces("projects/oceanic-coder", places);
    expect(ranked.map((r) => r.place.label)).not.toContain("West Africa Wander");
  });

  it("leads with the section's own page when nothing in it matches", () => {
    expect(rankPlaces("projects/oceanic-coder", places)[0].place.label).toBe("Projects");
    expect(rankPlaces("blog/zzzzzz", places)[0].place.label).toBe("Blog");
  });
});
