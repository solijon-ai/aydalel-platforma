import { describe, expect, it } from "vitest";

import { categoryLabel, dictCategoryLabel, humanizeCode } from "@/lib/category";
import { getDictionary } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/locales";

describe("kategoriya nomi", () => {
  it("API tarjimasi birinchi o'rinda", () => {
    expect(categoryLabel("boards", "ДСП", getDictionary("ru"))).toBe("ДСП");
  });

  it("tarjima bo'lmasa — lug'atdagi umumiy kod, xom kod chiqmaydi", () => {
    for (const lang of LOCALES) {
      const label = categoryLabel("boards", null, getDictionary(lang));
      expect(label).toBeTruthy();
      expect(label).not.toBe("boards");
    }
    expect(categoryLabel("boards", null, getDictionary("ru"))).toBe("Плиты");
    expect(categoryLabel("paving", "  ", getDictionary("uz"))).toBe("Bruschatka");
  });

  it("birlik/ko'plik va registr farqi", () => {
    const ru = getDictionary("ru");
    expect(dictCategoryLabel("curb", ru)).toBe("Бордюр");
    expect(dictCategoryLabel("Curbs", ru)).toBe("Бордюр");
    expect(dictCategoryLabel("block", ru)).toBe("Блоки");
    expect(dictCategoryLabel("unknown_thing", ru)).toBeNull();
  });

  it("noma'lum kod odam o'qiy oladigan ko'rinishda", () => {
    expect(humanizeCode("garden_decor")).toBe("Garden decor");
    expect(categoryLabel("garden-decor", null, getDictionary("en"))).toBe("Garden decor");
  });

  it("kod bo'sh bo'lsa — null", () => {
    expect(categoryLabel(null, null, getDictionary("en"))).toBeNull();
    expect(categoryLabel("", undefined, getDictionary("en"))).toBeNull();
  });

  it("barcha tillarda bir xil kategoriya kalitlari", () => {
    const keys = Object.keys(getDictionary("uz").categories).sort();
    for (const lang of LOCALES) {
      expect(Object.keys(getDictionary(lang).categories).sort()).toEqual(keys);
    }
  });
});
