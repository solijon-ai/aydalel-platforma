import { describe, expect, it } from "vitest";
import {
  cleanCharacteristics,
  emptyLocalizedToObject,
  moveItem,
  qtyBoundsValid,
} from "./furnitureCatalog";

describe("furniture catalog helpers", () => {
  it("validates quantity bounds like the server", () => {
    expect(qtyBoundsValid(0, 0, 1)).toBe(true);
    expect(qtyBoundsValid(1, 2, 2)).toBe(true);
    expect(qtyBoundsValid(0, 3, 2)).toBe(false);
    expect(qtyBoundsValid(2, 1, 3)).toBe(false);
    expect(qtyBoundsValid(0, 0, 0)).toBe(false);
    expect(qtyBoundsValid(0, 1, 100)).toBe(false);
    expect(qtyBoundsValid(0, 1.5, 2)).toBe(false);
  });

  it("moves photos within bounds", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("drops empty characteristic rows and groups", () => {
    expect(
      cleanCharacteristics([
        {
          title: { uz: " Materiallar ", ru: "" },
          items: [
            { label: { uz: "Korpus" }, value: { uz: "LDSP" } },
            { label: { uz: "" }, value: { uz: "x" } },
          ],
        },
        { title: { uz: "" }, items: [] },
      ]),
    ).toEqual([
      { title: { uz: "Materiallar" }, items: [{ label: { uz: "Korpus" }, value: { uz: "LDSP" } }] },
    ]);
  });

  it("sends {} instead of null for cleared localized text", () => {
    expect(
      emptyLocalizedToObject({ description: null, name: { uz: "A" } }, ["description"]),
    ).toEqual({ description: {}, name: { uz: "A" } });
  });
});
