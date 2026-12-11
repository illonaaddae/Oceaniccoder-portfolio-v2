import { describe, expect, it } from "vitest";
import type { BlogPost } from "@/types";
import { filterPosts, groupByYear, neighbours, readTimeOf, topicsOf } from "./indexModel";

const post = (over: Partial<BlogPost>): BlogPost => ({
  $id: over.slug ?? "x",
  title: "Title",
  slug: "x",
  excerpt: "",
  content: "",
  ...over,
});

const posts = [
  post({
    slug: "a",
    title: "Nvidia and Hugging Face",
    category: "AI & Data",
    publishedAt: "2026-09-02",
  }),
  post({ slug: "b", title: "GADS 2026", category: "Tech News", publishedAt: "2026-09-01" }),
  post({
    slug: "c",
    title: "git reflog",
    category: "Tutorial",
    excerpt: "Undo a hard reset",
    publishedAt: "2026-05-10",
  }),
  post({ slug: "d", title: "Women in tech", category: "Leadership", publishedAt: "2025-01-10" }),
  post({
    slug: "e",
    title: "Inclusive communities",
    category: "AI & Data",
    publishedAt: "2025-01-05",
  }),
];

describe("topicsOf", () => {
  it("counts each category, biggest first, then by name", () => {
    expect(topicsOf(posts)).toEqual([
      { name: "AI & Data", count: 2 },
      { name: "Leadership", count: 1 },
      { name: "Tech News", count: 1 },
      { name: "Tutorial", count: 1 },
    ]);
  });
});

describe("filterPosts", () => {
  it("keeps everything with no topic or query", () => {
    expect(filterPosts(posts, null, "")).toHaveLength(5);
  });
  it("filters by topic", () => {
    expect(filterPosts(posts, "AI & Data", "").map((p) => p.slug)).toEqual(["a", "e"]);
  });
  it("searches title, excerpt and category, ignoring case and extra spaces", () => {
    expect(filterPosts(posts, null, "  HARD reset ").map((p) => p.slug)).toEqual(["c"]);
    expect(filterPosts(posts, null, "leadership").map((p) => p.slug)).toEqual(["d"]);
  });
  it("combines topic and query", () => {
    expect(filterPosts(posts, "AI & Data", "inclusive").map((p) => p.slug)).toEqual(["e"]);
  });
});

describe("groupByYear", () => {
  it("groups in the order given, newest year first", () => {
    expect(groupByYear(posts).map((g) => [g.year, g.posts.length])).toEqual([
      ["2026", 3],
      ["2025", 2],
    ]);
  });
  it("puts undated posts last", () => {
    const groups = groupByYear([post({ slug: "z" }), ...posts.slice(0, 1)]);
    expect(groups.map((g) => g.year)).toEqual(["2026", "Undated"]);
  });
});

describe("readTimeOf", () => {
  it("prefers the stored read time", () => {
    expect(readTimeOf(post({ readTime: "6 min read", content: "word" }))).toBe("6 min read");
  });
  it("estimates from the words at 220 a minute, at least 1", () => {
    expect(readTimeOf(post({ content: "word ".repeat(660) }))).toBe("3 min read");
    expect(readTimeOf(post({ content: "short" }))).toBe("1 min read");
  });
  it("gives nothing for an empty post", () => {
    expect(readTimeOf(post({ content: "" }))).toBe("");
  });
});

describe("neighbours", () => {
  it("finds the newer and older post", () => {
    const { newer, older } = neighbours(posts, "c");
    expect([newer?.slug, older?.slug]).toEqual(["b", "d"]);
  });
  it("has no newer post at the top and no older at the bottom", () => {
    expect(neighbours(posts, "a").newer).toBeNull();
    expect(neighbours(posts, "e").older).toBeNull();
  });
  it("gives nothing for an unknown slug", () => {
    expect(neighbours(posts, "nope")).toEqual({ newer: null, older: null });
  });
});
