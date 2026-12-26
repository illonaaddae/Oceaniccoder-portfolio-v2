import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import {
  getJson,
  getRow,
  listRows,
  manageCreate,
  manageDelete,
  manageUpdate,
  setAdminReads,
  submitRow,
} from "./dataApi";

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type FetchFn = (...args: Parameters<typeof fetch>) => Promise<Response>;
let fetchMock: Mock<FetchFn>;
const requestedUrl = () => fetchMock.mock.calls[0][0] as string;

beforeEach(() => {
  fetchMock = vi.fn<FetchFn>(async () => jsonResponse(200, { total: 0, documents: [] }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAdminReads(false);
  window.history.replaceState({}, "", "/");
});

describe("reads", () => {
  it("go through /api/manage in the signed-in admin dashboard", async () => {
    window.history.replaceState({}, "", "/admin/dashboard");
    setAdminReads(true);

    await listRows("projects", { orderBy: "order" });
    await getRow("projects", "p 1");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/manage/projects?orderBy=order");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/manage/projects/p%201");
  });

  it("go through /api/data on the read-only /dashboard, even with admin reads on", async () => {
    window.history.replaceState({}, "", "/dashboard");
    setAdminReads(true);

    await listRows("projects");

    expect(requestedUrl()).toBe("/api/data/projects");
  });

  it("go through /api/data under /admin until the dashboard turns admin reads on", async () => {
    window.history.replaceState({}, "", "/admin/dashboard");

    await listRows("projects");

    expect(requestedUrl()).toBe("/api/data/projects");
  });
});

describe("admin writes", () => {
  it("send JSON to /api/manage", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(201, { $id: "new" }));

    expect(await manageCreate("projects", { title: "New" })).toEqual({ $id: "new" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/manage/projects");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"title":"New"}',
    });
  });

  it("reject with the server's error message", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(409, { error: "This item changed meanwhile. Reload and try again." }),
    );

    await expect(manageUpdate("projects", "p1", { title: "x" })).rejects.toThrow(
      "This item changed meanwhile. Reload and try again.",
    );
  });

  it("reject with the response status, so a caller can tell a conflict from a refusal", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(409, { error: "Changed." }));
    await expect(manageUpdate("settings", "s1", { value: "x" })).rejects.toMatchObject({
      message: "Changed.",
      status: 409,
    });

    fetchMock.mockImplementation(async () => jsonResponse(400, { error: "Too long." }));
    await expect(manageCreate("settings", { value: "x" })).rejects.toMatchObject({
      message: "Too long.",
      status: 400,
    });
  });

  it("send If-Match when given the row's version", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { $id: "s1" }));
    await manageUpdate("settings", "s1", { value: "x" }, undefined, { ifMatch: '"etag-2"' });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "PATCH",
      headers: { "Content-Type": "application/json", "If-Match": '"etag-2"' },
    });
    await manageUpdate("settings", "s1", { value: "x" });
    expect(fetchMock.mock.calls[1][1]?.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("reject with the method and status when the server sends no message", async () => {
    fetchMock.mockImplementation(async () => new Response("Bad gateway", { status: 502 }));

    await expect(manageUpdate("projects", "p1", { title: "x" })).rejects.toThrow(
      "PATCH projects/p1 failed (502)",
    );
  });

  it("resolve a 204 delete with no body", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));

    await expect(manageDelete("projects", "p1")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "DELETE", body: undefined });
  });
});

describe("dataApi requests", () => {
  it("passes an abort signal through submitRow to fetch", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 201 }));
    const signal = new AbortController().signal;

    await submitRow("messages", { name: "Ada" }, "tok", {}, { signal });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/submit/messages"),
      expect.objectContaining({ signal }),
    );
  });
});

describe("getJson timeout", () => {
  // A fetch that only ends when its signal aborts, like a hung server.
  const hangUntilAborted = () =>
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    );

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("gives up on a read after 8 seconds", async () => {
    const timeout = new AbortController();
    const spy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    hangUntilAborted();

    const read = getJson("/api/data/projects");
    expect(spy).toHaveBeenCalledWith(8000);
    timeout.abort(Object.assign(new Error("timed out"), { name: "TimeoutError" }));

    await expect(read).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("still stops when the caller aborts first", async () => {
    hangUntilAborted();
    const caller = new AbortController();

    const read = getJson("/api/data/projects", { signal: caller.signal });
    caller.abort(Object.assign(new Error("left the page"), { name: "AbortError" }));

    await expect(read).rejects.toMatchObject({ name: "AbortError" });
  });

  it("times out without AbortSignal.timeout or AbortSignal.any (older browsers)", async () => {
    vi.useFakeTimers();
    const saved = (["timeout", "any"] as const).map(
      (key) => [key, Object.getOwnPropertyDescriptor(AbortSignal, key)] as const,
    );
    for (const [key] of saved) {
      Object.defineProperty(AbortSignal, key, { value: undefined, configurable: true });
    }
    try {
      hangUntilAborted();
      const read = getJson("/api/data/projects", { signal: new AbortController().signal });
      const settled = expect(read).rejects.toMatchObject({ name: "TimeoutError" });
      await vi.advanceTimersByTimeAsync(8000);
      await settled;
    } finally {
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(AbortSignal, key, descriptor);
        else delete (AbortSignal as unknown as Record<string, unknown>)[key];
      }
    }
  });
});
