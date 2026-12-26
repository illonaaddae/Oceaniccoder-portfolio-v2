import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { getTraffic } from "@/services/api/insights";
import { clearTrafficCache } from "../Traffic/useTraffic";
import { tapsFrom, useLinkTaps } from "./useLinkTaps";

vi.mock("@/services/api/insights", () => ({ getTraffic: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  clearTrafficCache();
});

describe("tapsFrom", () => {
  it("maps link_tap:<id> events to counts by id and skips other events", () => {
    expect(
      tapsFrom([
        { key: "link_tap:instagram", count: 7 },
        { key: "link_tap:kind-words", count: 2 },
        { key: "subscribe", count: 3 },
        { key: "link_tap:", count: 9 },
        { key: "link_tap:x" },
      ]),
    ).toEqual({ instagram: 7, "kind-words": 2, x: 0 });
  });
});

describe("useLinkTaps", () => {
  it("reads the last 30 days of insights", async () => {
    vi.mocked(getTraffic).mockResolvedValue({
      events: [{ key: "link_tap:github", count: 4 }],
    } as never);
    const { result } = renderHook(() => useLinkTaps(new Date("2026-12-26T10:00:00Z")));
    await waitFor(() => expect(result.current.taps).toEqual({ github: 4 }));
    expect(getTraffic).toHaveBeenCalledWith("2026-11-27", "2026-12-26");
  });

  it("gives no counts when insights can't be read", async () => {
    vi.mocked(getTraffic).mockRejectedValue(new Error("down"));
    const { result } = renderHook(() => useLinkTaps());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.taps).toBeNull();
  });
});
