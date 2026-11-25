import { describe, expect, it } from "vitest";

import { normalizeLang } from "./index";

describe("normalizeLang", () => {
  it("qo'llab-quvvatlanadigan tillar o'zi", () => {
    expect(normalizeLang("uz")).toBe("uz");
    expect(normalizeLang("ru-RU")).toBe("ru");
    expect(normalizeLang("en_US")).toBe("en");
  });
  it("MDH → ru, qolgani → en, noma'lum → uz", () => {
    expect(normalizeLang("kk")).toBe("ru");
    expect(normalizeLang("zh-hans")).toBe("en");
    expect(normalizeLang("de")).toBe("en");
    expect(normalizeLang("")).toBe("uz");
    expect(normalizeLang(null)).toBe("uz");
  });
});
