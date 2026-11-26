import { describe, expect, it } from "vitest";
import {
  addDecimal,
  compareDecimal,
  mulDecimal,
  percentOf,
  shareOf,
  divPow10,
  formatMoney,
  formatMoneyShort,
  formatNumber,
  isPositive,
  normalizeDecimalInput,
  parseDecimal,
  toPercent,
} from "./money";

const N = " ";

describe("formatMoney", () => {
  it("UZS: tiyinsiz, bo'sh joy bilan guruhlash", () => {
    expect(formatMoney("1234567.50", "UZS", "uz")).toBe(`1${N}234${N}568${N}so'm`);
    expect(formatMoney("1234567.49", "UZS", "ru")).toBe(`1${N}234${N}567${N}сум`);
    expect(formatMoney("1234567", "UZS", "en")).toBe(`1,234,567${N}UZS`);
  });

  it("USD: en — oldida belgi va nuqta; uz/ru — vergul va keyin belgi", () => {
    expect(formatMoney("1234.5", "USD", "en")).toBe("$1,234.50");
    expect(formatMoney("1234.5", "USD", "uz")).toBe(`1${N}234,50${N}$`);
    expect(formatMoney("1234.00", "USD", "ru")).toBe(`1${N}234${N}$`);
  });

  it("float xatosiz: katta va aniq summalar", () => {
    expect(formatMoney("9007199254740993.01", "USD", "en")).toBe("$9,007,199,254,740,993.01");
    expect(formatMoney("0.105", "USD", "en")).toBe("$0.11");
    expect(formatMoney("0.995", "USD", "en")).toBe("$1");
  });

  it("manfiy, nol va bo'sh qiymatlar", () => {
    expect(formatMoney("-15.5", "USD", "en")).toBe("−$15.50");
    expect(formatMoney("-0.00", "USD", "en")).toBe("$0");
    expect(formatMoney(null, "USD", "en")).toBe("—");
    expect(formatMoney("abc", "USD", "en")).toBe("—");
  });

  it("noma'lum valyuta kodi bilan", () => {
    expect(formatMoney("10", "KZT", "uz")).toBe(`10${N}KZT`);
  });
});

describe("formatMoneyShort", () => {
  it("million va milliardlarni qisqartiradi", () => {
    expect(formatMoneyShort("12500000", "UZS", "uz")).toBe(`12,5${N}mln${N}so'm`);
    expect(formatMoneyShort("1250000000", "UZS", "ru")).toBe(`1,3${N}млрд${N}сум`);
    expect(formatMoneyShort("999999", "USD", "en")).toBe("$999,999");
  });
});

describe("formatNumber", () => {
  it("ortiqcha nollarsiz", () => {
    expect(formatNumber("300.00", "uz")).toBe("300");
    expect(formatNumber("1.80", "uz")).toBe("1,8");
    expect(formatNumber("12345.678", "en")).toBe("12,345.68");
  });
});

describe("decimal yordamchilar", () => {
  it("addDecimal BigInt bilan aniq qo'shadi", () => {
    expect(addDecimal("0.1", "0.2")).toBe("0.3");
    expect(addDecimal("100", "-0.25")).toBe("99.75");
    expect(addDecimal("-1.5", "1.5")).toBe("0.0");
    expect(addDecimal(null, "7")).toBe("7");
  });

  it("parseDecimal vergulni qabul qiladi", () => {
    expect(parseDecimal("12,5")).toEqual({ negative: false, int: "12", frac: "5" });
    expect(parseDecimal("")).toBeNull();
  });

  it("normalizeDecimalInput", () => {
    expect(normalizeDecimalInput("12,5")).toBe("12.5");
    expect(normalizeDecimalInput("-3")).toBeNull();
    expect(normalizeDecimalInput("1 000")).toBe("1000");
  });

  it("toPercent va isPositive", () => {
    expect(toPercent("0.734")).toBe(73);
    expect(toPercent("1.2")).toBe(120);
    expect(toPercent("0.005")).toBe(1);
    expect(isPositive("0.00")).toBe(false);
    expect(isPositive("0.01")).toBe(true);
    expect(isPositive("-1")).toBe(false);
  });

  it("divPow10: kg → t", () => {
    expect(divPow10("24000", 3)).toBe("24.000");
    expect(divPow10("480.5", 3)).toBe("0.4805");
    expect(formatNumber(divPow10("24000", 3), "uz")).toBe("24");
  });
});

describe("mulDecimal / percentOf / compareDecimal / shareOf", () => {
  it("aniq ko'paytiradi va yaxlitlaydi", () => {
    expect(mulDecimal("300.000", "5.50")).toBe("1650.00");
    expect(mulDecimal("0.1", "0.2", 2)).toBe("0.02");
    expect(mulDecimal("1.005", "1", 2)).toBe("1.01");
    expect(mulDecimal("3", "7", 0)).toBe("21");
    expect(percentOf("1500.00", "10")).toBe("150.00");
    expect(percentOf("1234.56", 5)).toBe("61.73");
    expect(percentOf("999.99", "0")).toBe("0.00");
    expect(percentOf(null, 10)).toBe("0.00");
  });

  it("solishtiradi", () => {
    expect(compareDecimal("150.00", "150")).toBe(0);
    expect(compareDecimal("150.01", "150")).toBe(1);
    expect(compareDecimal("99.99", "100")).toBe(-1);
    expect(compareDecimal(null, "0")).toBe(0);
  });

  it("ulushni foizda hisoblaydi", () => {
    expect(shareOf("150", "1500.00")).toBe("10");
    expect(shareOf("1", "3")).toBe("33.3");
    expect(shareOf("61.73", "1234.56")).toBe("5");
    expect(shareOf("0", "100")).toBe("0");
    expect(shareOf("5", "0")).toBeNull();
    expect(shareOf(null, "10")).toBeNull();
  });
});
