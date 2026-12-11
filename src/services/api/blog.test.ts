import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlogPostNotFoundError, getBlogPostBySlug } from "./blog";

const api = vi.hoisted(() => ({
  listRows: vi.fn(),
  manageCreate: vi.fn(),
  manageDelete: vi.fn(),
  manageUpdate: vi.fn(),
}));
vi.mock("./dataApi", () => api);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("getBlogPostBySlug", () => {
  it("throws BlogPostNotFoundError when the API has no post with that slug", async () => {
    api.listRows.mockResolvedValue({ documents: [], total: 0 });
    const err = await getBlogPostBySlug("nope").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BlogPostNotFoundError);
    // Older callers match on the message.
    expect((err as Error).message).toBe("Blog post not found");
  });

  it("passes other failures through, so callers can tell them apart", async () => {
    api.listRows.mockRejectedValue(new Error("401"));
    const err = await getBlogPostBySlug("any").catch((e: unknown) => e);
    expect((err as Error).message).toBe("401");
    expect(err instanceof BlogPostNotFoundError).toBe(false);
  });
});
