import { describe, expect, it } from "vitest";

import { detectUiLang } from "./detect";

describe("detectUiLang", () => {
  it("mos til ro'yxatdan topiladi", () => {
    expect(detectUiLang(["uz-UZ", "ru"])).toBe("uz");
    expect(detectUiLang(["de-DE", "ru-RU"])).toBe("ru");
    expect(detectUiLang(["en-GB"])).toBe("en");
    expect(detectUiLang(["zh-CN", "en"])).toBe("zh");
  });
  it("mos til yo'q → mintaqa: MDH → ru, qolgani → en", () => {
    expect(detectUiLang(["kk-KZ"])).toBe("ru");
    expect(detectUiLang(["fr-FR", "it"])).toBe("en");
    expect(detectUiLang(["tr-TR"])).toBe("en");
  });
  it("bo'sh ro'yxat → uz", () => {
    expect(detectUiLang([])).toBe("uz");
    expect(detectUiLang(undefined)).toBe("uz");
  });
});
