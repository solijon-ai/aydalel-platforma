import { describe, expect, it } from "vitest";
import { emptyLike, isLocalizedText, newItemFor, parseJson, removeAt, setAt } from "./jsonShape";

describe("structured JSON editing helpers", () => {
  const steps = [
    { code: "clarify", title: { uz: "Nega?", ru: "Почему?" }, weight: 2, required: true },
  ];

  it("builds an empty copy of the first item for a new list element", () => {
    expect(newItemFor(steps)).toEqual({
      code: "",
      title: { uz: "", ru: "" },
      weight: 0,
      required: false,
    });
    expect(newItemFor([])).toBe("");
    expect(newItemFor([], { field: "", op: "eq" })).toEqual({ field: "", op: "eq" });
    expect(emptyLike(["a"])).toEqual([]);
  });

  it("sets and removes values by path without mutating the original", () => {
    const next = setAt(steps, [0, "title", "ru"], "Зачем?");
    expect(next).toEqual([{ ...steps[0], title: { uz: "Nega?", ru: "Зачем?" } }]);
    expect(steps[0]?.title.ru).toBe("Почему?");
    expect(removeAt(steps, [0, "weight"])).toEqual([
      { code: "clarify", title: { uz: "Nega?", ru: "Почему?" }, required: true },
    ]);
    expect(removeAt([1, 2, 3], [1])).toEqual([1, 3]);
    expect(setAt({}, ["a"], 1)).toEqual({ a: 1 });
  });

  it("recognises localized text and parses input safely", () => {
    expect(isLocalizedText({ uz: "a", en: "b" })).toBe(true);
    expect(isLocalizedText({ uz: "a", code: "b" })).toBe(false);
    expect(isLocalizedText({})).toBe(false);
    expect(parseJson("", [])).toEqual([]);
    expect(parseJson("{", {})).toBeUndefined();
    expect(parseJson('{"a":1}', {})).toEqual({ a: 1 });
  });
});
