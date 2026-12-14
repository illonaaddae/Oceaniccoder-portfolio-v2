import { describe, expect, it, vi } from "vitest";
import { deleteEach } from "./cleanUp";

describe("deleteEach", () => {
  it("deletes every id, at most `concurrency` at a time, and keeps going past a failure", async () => {
    let running = 0;
    let peak = 0;
    const deleteOne = vi.fn(async (id: string) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 1));
      running -= 1;
      if (id === "c") throw new Error("nope");
    });
    const progress: number[] = [];
    const ids = ["a", "b", "c", "d", "e", "f"];
    const out = await deleteEach(ids, deleteOne, (n) => progress.push(n), 2);

    expect(deleteOne).toHaveBeenCalledTimes(6);
    expect(peak).toBe(2);
    expect(out.failed).toEqual(["c"]);
    expect(out.deleted.sort()).toEqual(["a", "b", "d", "e", "f"]);
    expect(progress).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("does nothing for no ids", async () => {
    const deleteOne = vi.fn();
    expect(await deleteEach([], deleteOne, vi.fn())).toEqual({ deleted: [], failed: [] });
    expect(deleteOne).not.toHaveBeenCalled();
  });
});
