import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import {
  fetchAllBlogViewStats,
  getAllBlogViewStats,
  getPostViewStats,
  recordBlogView,
} from "./blogViews";

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type FetchFn = (...args: Parameters<typeof fetch>) => Promise<Response>;
let fetchMock: Mock<FetchFn>;

beforeEach(() => {
  fetchMock = vi.fn<FetchFn>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("blog view stats", () => {
  it("reads one post's stats from the counters API", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { readers: 2, reads: 4 }));

    expect(await getPostViewStats("p 1")).toEqual({ readers: 2, reads: 4 });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/counters/blog-views?postId=p%201");
  });

  it("returns zeroes rather than throwing when the read fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { error: "down" }));

    expect(await getPostViewStats("p1")).toEqual({ readers: 0, reads: 0 });
  });

  it("reads every post's stats in one request", async () => {
    const stats = { p1: { readers: 1, reads: 2 }, p2: { readers: 2, reads: 2 } };
    fetchMock.mockResolvedValue(jsonResponse(200, stats));

    expect(await getAllBlogViewStats()).toEqual(stats);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/counters/blog-views");
  });

  it("returns no stats rather than throwing when the list fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    expect(await getAllBlogViewStats()).toEqual({});
  });

  it("lets the dashboard see a failure instead of zero readers", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    await expect(fetchAllBlogViewStats()).rejects.toThrow("offline");
  });
});

describe("recordBlogView", () => {
  it("gets a signed visitor cookie first, then posts the view", async () => {
    localStorage.setItem("blog_visitor_id", "visitor_abc123def");
    fetchMock.mockImplementation(async (url) =>
      String(url) === "/api/counters/visitor"
        ? jsonResponse(200, { ok: true })
        : jsonResponse(200, { readers: 1, reads: 3 }),
    );

    const stats = await recordBlogView("p1");

    const [[visitorUrl, visitorInit], [url, init]] = fetchMock.mock.calls;
    expect(visitorUrl).toBe("/api/counters/visitor");
    expect(JSON.parse(visitorInit?.body as string)).toEqual({ visitorId: "visitor_abc123def" });
    expect(url).toBe("/api/counters/blog-view");
    expect(JSON.parse(init?.body as string)).toEqual({ postId: "p1" });
    expect(stats).toEqual({ readers: 1, reads: 3 });

    await recordBlogView("p2");
    expect(fetchMock.mock.calls.filter(([u]) => u === "/api/counters/visitor")).toHaveLength(1);
    localStorage.removeItem("blog_visitor_id");
  });

  it("swallows write failures so the article still renders", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));

    expect(await recordBlogView("p1")).toBeNull();
  });
});
