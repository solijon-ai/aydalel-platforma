import { describe, expect, it } from "vitest";
import { contactKindOptions } from "./contactKinds";

describe("mijoz turlari (shablondan)", () => {
  it("kodlar tartibi saqlanadi, nom joriy tilda yoki uz'da", () => {
    const out = contactKindOptions(
      [
        { code: "student", name: { uz: "O'quvchi", ru: "Ученик" } },
        { code: "parent", name: null },
        { code: "student" },
        { code: "walk_in", name: { uz: "Kelib ketuvchi" } },
      ],
      "ru",
    );
    expect(out.options).toEqual(["student", "parent", "walk_in"]);
    expect(out.labels).toEqual({ student: "Ученик", walk_in: "Kelib ketuvchi" });
  });
});
