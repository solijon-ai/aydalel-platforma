import { describe, expect, it } from "vitest";
import { chunkIds, flattenPages, shownOfTotal } from "./paging";

describe("sahifalash", () => {
  it("sahifalar yig'iladi, takror tashlanadi, total birinchi sahifadan", () => {
    const out = flattenPages([
      { items: [{ id: "a" }, { id: "b" }], next_cursor: "b", total: 3 },
      { items: [{ id: "b" }, { id: "c" }], next_cursor: null },
    ]);
    expect(out.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(out.total).toBe(3);
    expect(flattenPages(undefined)).toEqual({ items: [], total: null });
  });

  it("ID bo'laklari", () => {
    expect(chunkIds(["c", null, "a", "b", "a", undefined], 2)).toEqual(["a,b", "c"]);
    expect(chunkIds([], 100)).toEqual([]);
  });

  it("yuklangan / jami", () => {
    expect(shownOfTotal(50, 230)).toBe("50 / 230");
    expect(shownOfTotal(50, 50)).toBeNull();
    expect(shownOfTotal(50, null)).toBeNull();
  });
});
