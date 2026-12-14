import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type FetchFn = (...args: Parameters<typeof fetch>) => Promise<Response>;
let fetchMock: Mock<FetchFn>;
let failing = false;

// The module remembers its reads for the page load, so each test gets a fresh copy.
async function load() {
  vi.resetModules();
  return import("./aboutLive");
}

beforeEach(() => {
  failing = false;
  fetchMock = vi.fn<FetchFn>(async (url) => {
    if (failing) throw new TypeError("offline");
    const u = String(url);
    if (u.endsWith("/about"))
      return jsonResponse({
        documents: [{ studentsMentored: 42, aboutBio: "Her own bio.", aboutStory: "One.\n\nTwo." }],
      });
    return jsonResponse({ documents: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useAboutLive", () => {
  it("reads the dashboard once for every page that shows it", async () => {
    const { useAboutLive } = await load();

    const home = renderHook(() => useAboutLive());
    await waitFor(() => expect(home.result.current.studentsMentored).toBe(42));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // The words she saved replace the page's; the ones she didn't keep it.
    expect(home.result.current.text.bio).toBe("Her own bio.");
    expect(home.result.current.text.story).toEqual(["One.", "Two."]);
    expect(home.result.current.text.basedIn).toBe("Accra, Ghana");

    // About opens after Home: no second round of reads, and no flash of the snapshot.
    const about = renderHook(() => useAboutLive());
    expect(about.result.current.studentsMentored).toBe(42);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("tries again on the next page after a failed read", async () => {
    const { useAboutLive } = await load();
    failing = true;

    const first = renderHook(() => useAboutLive());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 0));
    expect(first.result.current.studentsMentored).toBe(20);

    failing = false;
    const second = renderHook(() => useAboutLive());
    await waitFor(() => expect(second.result.current.studentsMentored).toBe(42));
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
