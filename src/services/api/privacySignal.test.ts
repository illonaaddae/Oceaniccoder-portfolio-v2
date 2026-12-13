import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";

// Do Not Track and Global Privacy Control: the privacy notice promises that
// nothing is counted, so no counter request and no visitor cookie for reads.

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type FetchFn = (...args: Parameters<typeof fetch>) => Promise<Response>;
let fetchMock: Mock<FetchFn>;
const urls = () => fetchMock.mock.calls.map(([u]) => String(u));
const posts = () =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([u]) => String(u));

// visitor.ts remembers its request for the page load, so each test gets a
// fresh copy of the modules.
async function load() {
  vi.resetModules();
  const [site, blog, reactions] = await Promise.all([
    import("./siteViews"),
    import("./blogViews"),
    import("./reactions"),
  ]);
  return { ...site, ...blog, ...reactions };
}

beforeEach(() => {
  fetchMock = vi.fn<FetchFn>(async (url) => {
    const u = String(url);
    if (u.startsWith("/api/counters/reactions")) {
      return jsonResponse(200, { likes: 1, dislikes: 0, mine: null });
    }
    if (u === "/api/counters/site-view") return jsonResponse(200, { count: 7 });
    if (u === "/api/counters/visitor") return jsonResponse(200, { ok: true });
    return jsonResponse(200, { readers: 1, reads: 1 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const withSignal = (nav: Record<string, unknown>) =>
  vi.stubGlobal("navigator", { ...window.navigator, ...nav });

describe.each([
  ["Do Not Track", { doNotTrack: "1" }],
  ["Do Not Track (older Firefox)", { doNotTrack: "yes" }],
  ["Global Privacy Control", { globalPrivacyControl: true }],
])("with %s", (_label, nav) => {
  beforeEach(() => withSignal(nav));

  it("sends no site view", async () => {
    const { incrementSiteViews } = await load();
    expect(await incrementSiteViews()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("records no blog read and asks for no visitor cookie", async () => {
    const { recordBlogView } = await load();
    expect(await recordBlogView("p1")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads reactions without asking for a visitor cookie", async () => {
    const { getVisitorReaction } = await load();
    expect(await getVisitorReaction("p1")).toBeNull();
    expect(urls()).toEqual(["/api/counters/reactions?postId=p1"]);
  });

  // A like is something the reader does on purpose, and the server needs the
  // cookie to let them change it later, so clicking still sets it.
  it("still sets the cookie when the reader reacts", async () => {
    const { addReaction } = await load();
    await addReaction("p1", "like");
    expect(posts()).toEqual(["/api/counters/visitor", "/api/counters/reaction"]);
  });
});

describe("without a privacy signal", () => {
  beforeEach(() => withSignal({ doNotTrack: null, globalPrivacyControl: undefined }));

  it("counts the site view", async () => {
    const { incrementSiteViews } = await load();
    expect(await incrementSiteViews()).toBe(7);
    expect(posts()).toEqual(["/api/counters/site-view"]);
  });

  it("gets the visitor cookie, then records the read", async () => {
    const { recordBlogView } = await load();
    await recordBlogView("p1");
    expect(posts()).toEqual(["/api/counters/visitor", "/api/counters/blog-view"]);
  });
});
