import { describe, expect, it } from "vitest";

import { isThemeChoice, resolveTheme } from "./theme";

describe("theme", () => {
  it("tanlov + tizim → rejim", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("faqat ma'lum qiymatlar", () => {
    expect(isThemeChoice("dark")).toBe(true);
    expect(isThemeChoice("blue")).toBe(false);
    expect(isThemeChoice(null)).toBe(false);
  });
});
