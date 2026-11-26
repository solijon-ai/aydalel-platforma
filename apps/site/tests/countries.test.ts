import { describe, expect, it } from "vitest";

import { COUNTRY_CODES, countryOptions, isCountryCode } from "@/lib/countries";
import { INTL_LOCALE, LOCALES } from "@/lib/i18n/locales";

describe("davlatlar ro'yxati (ISO 3166-1 alpha-2)", () => {
  it("249 ta takrorsiz ikki harfli kod", () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect(COUNTRY_CODES.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
    for (const code of ["UZ", "TR", "DE", "CN", "KZ", "RU", "GE", "PL", "US"]) {
      expect(isCountryCode(code)).toBe(true);
    }
    expect(isCountryCode("XX")).toBe(false);
    expect(isCountryCode("uz")).toBe(false);
    expect(isCountryCode(null)).toBe(false);
  });

  it("har bir kod Intl'ga ma'lum (nomi kodning o'zi emas)", () => {
    const options = countryOptions("en-US");
    expect(options).toHaveLength(249);
    expect(options.filter((option) => option.name === option.code)).toEqual([]);
  });

  it("nomlar sahifa tilida, qiymat — kod", () => {
    const name = (locale: string, code: string) =>
      countryOptions(locale).find((option) => option.code === code)?.name;
    expect(name("en-US", "DE")).toBe("Germany");
    expect(name("ru-RU", "DE")).toBe("Германия");
    expect(name("tr-TR", "DE")).toBe("Almanya");
    expect(name("zh-CN", "DE")).toBe("德国");
    expect(name("uz-Latn-UZ", "DE")).toBe("Germaniya");
    // "Ge" endi Gruziya bo'lib ketmaydi: foydalanuvchi nomni ko'rib tanlaydi
    expect(name("en-US", "GE")).toBe("Georgia");
  });

  it("har tilda shu til alifbosi bo'yicha tartiblangan", () => {
    for (const lang of LOCALES) {
      const locale = INTL_LOCALE[lang];
      const names = countryOptions(locale).map((option) => option.name);
      const sorted = [...names].sort(new Intl.Collator(locale).compare);
      expect(names).toEqual(sorted);
    }
    const english = countryOptions("en-US").map((option) => option.code);
    expect(english[0]).toBe("AF"); // Afghanistan
    expect(english.indexOf("DE")).toBeGreaterThan(english.indexOf("FR")); // Germany > France
  });

  it("noma'lum til tegi xato bermaydi", () => {
    expect(countryOptions("not a locale")).toHaveLength(249);
  });
});
