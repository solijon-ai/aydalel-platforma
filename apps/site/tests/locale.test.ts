import { describe, expect, it } from "vitest";

import {
  localizePath,
  negotiateLocale,
  parseAcceptLanguage,
  splitLocalePath,
} from "@/lib/i18n/locales";

describe("parseAcceptLanguage", () => {
  it("q-qiymat bo'yicha tartiblaydi, q=0 ni tashlaydi", () => {
    expect(parseAcceptLanguage("en;q=0.5, ru-RU, tr;q=0.8, de;q=0")).toEqual(["ru-ru", "tr", "en"]);
  });
  it("teng q da tartib saqlanadi", () => {
    expect(parseAcceptLanguage("zh-CN,zh;q=0.9,en;q=0.9")).toEqual(["zh-cn", "zh", "en"]);
  });
  it("bo'sh va buzilgan sarlavha", () => {
    expect(parseAcceptLanguage(null)).toEqual([]);
    expect(parseAcceptLanguage(" , ;q=1")).toEqual([]);
    expect(parseAcceptLanguage("ru;q=abc")).toEqual([]);
  });
});

describe("negotiateLocale", () => {
  it("asosiy subtegi bo'yicha moslaydi", () => {
    expect(negotiateLocale("zh-CN,zh;q=0.9")).toBe("zh");
    expect(negotiateLocale("tr-TR")).toBe("tr");
    expect(negotiateLocale("uz-Cyrl-UZ")).toBe("uz");
    expect(negotiateLocale("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
  });
  it("qo'llab-quvvatlanmagan tildan keyingisiga o'tadi", () => {
    expect(negotiateLocale("de-DE,fr;q=0.9,en;q=0.5")).toBe("en");
  });
  it("mos til yo'q yoki sarlavha yo'q → standart (uz)", () => {
    expect(negotiateLocale("de-DE")).toBe("uz");
    expect(negotiateLocale(undefined)).toBe("uz");
    expect(negotiateLocale("*")).toBe("uz");
  });
  it("tanlangan til cookie'si ustun", () => {
    expect(negotiateLocale("ru-RU", { cookie: "en" })).toBe("en");
    expect(negotiateLocale("ru-RU", { cookie: "xx" })).toBe("ru");
  });
  it("cheklangan ro'yxat va boshqa standart", () => {
    expect(negotiateLocale("zh-CN", { supported: ["uz", "ru"], fallback: "ru" })).toBe("ru");
  });
});

describe("yo'llar", () => {
  it("splitLocalePath", () => {
    expect(splitLocalePath("/ru/products/x")).toEqual({ locale: "ru", rest: "/products/x" });
    expect(splitLocalePath("/uz")).toEqual({ locale: "uz", rest: "" });
    expect(splitLocalePath("/uz/")).toEqual({ locale: "uz", rest: "" });
    expect(splitLocalePath("/")).toEqual({ locale: null, rest: "" });
    expect(splitLocalePath("/products")).toEqual({ locale: null, rest: "/products" });
    expect(splitLocalePath("/uzb/x")).toEqual({ locale: null, rest: "/uzb/x" });
  });
  it("localizePath", () => {
    expect(localizePath("/ru/products/x", "zh")).toBe("/zh/products/x");
    expect(localizePath("/en", "tr")).toBe("/tr");
    expect(localizePath("/", "ru")).toBe("/ru");
  });
});
