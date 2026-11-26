import { describe, expect, it, vi } from "vitest";
import { createBatcher } from "./batcher";

const row = (id: string) => ({ id, name: `#${id}` });

describe("request batcher", () => {
  it("merges ids requested close together into one request and dedupes them", async () => {
    const fetchMany = vi.fn(async (ids: string[]) => ids.map(row));
    const fetchOne = vi.fn(async (id: string) => row(id));
    const batcher = createBatcher({ fetchMany, fetchOne, delay: 1 });
    const results = await Promise.all([
      batcher.load("a"),
      batcher.load("b"),
      batcher.load("a"),
      batcher.load("c"),
    ]);
    expect(results.map((r) => r.id)).toEqual(["a", "b", "a", "c"]);
    expect(fetchMany).toHaveBeenCalledTimes(1);
    expect(fetchMany).toHaveBeenCalledWith(["a", "b", "c"]);
    expect(fetchOne).not.toHaveBeenCalled();
  });

  it("uses the single request for a lone id and splits large batches", async () => {
    const fetchMany = vi.fn(async (ids: string[]) => ids.map(row));
    const fetchOne = vi.fn(async (id: string) => row(id));
    const batcher = createBatcher({ fetchMany, fetchOne, delay: 1, maxBatch: 2 });
    await batcher.load("solo");
    expect(fetchOne).toHaveBeenCalledWith("solo");
    await Promise.all(["a", "b", "c", "d", "e"].map((id) => batcher.load(id)));
    expect(fetchMany.mock.calls.map((c) => c[0])).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(fetchOne).toHaveBeenCalledWith("e");
  });

  it("falls back to single requests for ids missing from the batch or when the batch fails", async () => {
    const fetchOne = vi.fn(async (id: string) => {
      if (id === "gone") throw new Error("not found");
      return row(id);
    });
    const partial = createBatcher({
      fetchMany: async (ids: string[]) => ids.filter((id) => id === "a").map(row),
      fetchOne,
      delay: 1,
    });
    const [a, b, gone] = await Promise.allSettled([
      partial.load("a"),
      partial.load("b"),
      partial.load("gone"),
    ]);
    expect(a).toMatchObject({ status: "fulfilled", value: { id: "a" } });
    expect(b).toMatchObject({ status: "fulfilled", value: { id: "b" } });
    expect(gone.status).toBe("rejected");

    const failing = createBatcher({
      fetchMany: async () => {
        throw new Error("boom");
      },
      fetchOne,
      delay: 1,
    });
    const rows = await Promise.all([failing.load("x"), failing.load("y")]);
    expect(rows.map((r) => r.id)).toEqual(["x", "y"]);
  });
});
