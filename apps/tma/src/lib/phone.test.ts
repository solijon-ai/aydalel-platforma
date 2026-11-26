import { describe, expect, it } from "vitest";
import { cleanCountryCode, normalizePhone } from "./phone";

const ok = (value: string | null) => ({ ok: true, value });
const fail = (error: string) => ({ ok: false, error });

describe("normalizePhone", () => {
  it("to'liq xalqaro raqam", () => {
    expect(normalizePhone("+998 (90) 123-45-67", "998")).toEqual(ok("+998901234567"));
    expect(normalizePhone("+90 532 123 45 67", "998")).toEqual(ok("+905321234567"));
    expect(normalizePhone("00998901234567", "998")).toEqual(ok("+998901234567"));
    expect(normalizePhone("+998901234567")).toEqual(ok("+998901234567"));
  });

  it("mahalliy 9 xonali raqamga kompaniya kodi qo'shiladi", () => {
    expect(normalizePhone("90 123 45 67", "998")).toEqual(ok("+998901234567"));
    expect(normalizePhone("901234567", "+998")).toEqual(ok("+998901234567"));
    expect(normalizePhone("8 90 123 45 67", "998")).toEqual(ok("+998901234567"));
  });

  it("kodi bilan, lekin plyussiz yozilgan raqam", () => {
    expect(normalizePhone("998901234567", "998")).toEqual(ok("+998901234567"));
    expect(normalizePhone("998901234567")).toEqual(ok("+998901234567"));
  });

  it("boshqa davlat kodi uchun mahalliy uzunlik", () => {
    expect(normalizePhone("912 345 67 89", "7")).toEqual(ok("+79123456789"));
    expect(normalizePhone("123456789", "371")).toEqual(ok("+371123456789"));
  });

  it("bo'sh yoki faqat prefiks — telefon yo'q", () => {
    expect(normalizePhone("", "998")).toEqual(ok(null));
    expect(normalizePhone("   ", "998")).toEqual(ok(null));
    expect(normalizePhone("+998", "998")).toEqual(ok(null));
    expect(normalizePhone("+", "998")).toEqual(ok(null));
  });

  it("qisqa raqam jim null bo'lmaydi — xato qaytadi", () => {
    expect(normalizePhone("9012", "998")).toEqual(fail("too_short"));
    expect(normalizePhone("+99890", "998")).toEqual(fail("too_short"));
    expect(normalizePhone("+12345", "998")).toEqual(fail("too_short"));
  });

  it("juda uzun va yaroqsiz belgilar", () => {
    expect(normalizePhone("+9989012345671234567", "998")).toEqual(fail("too_long"));
    expect(normalizePhone("90 123 45 6x", "998")).toEqual(fail("invalid_chars"));
    expect(normalizePhone("tel: 901234567", "998")).toEqual(fail("invalid_chars"));
    expect(normalizePhone("90+1234567", "998")).toEqual(fail("invalid_chars"));
    expect(normalizePhone("+0901234567", "998")).toEqual(fail("invalid_chars"));
  });

  it("mamlakat kodi noma'lum bo'lsa to'liq raqam talab qilinadi", () => {
    expect(normalizePhone("901234567")).toEqual(fail("need_country_code"));
    expect(normalizePhone("90 123 45 67", null)).toEqual(fail("need_country_code"));
    expect(normalizePhone("+998 90 123 45 67", null)).toEqual(ok("+998901234567"));
  });

  it("mahalliydan uzun, to'liqdan qisqa — kod so'raladi", () => {
    expect(normalizePhone("9012345678", "998")).toEqual(fail("need_country_code"));
  });
});

describe("cleanCountryCode", () => {
  it("sozlama qiymatini tozalaydi", () => {
    expect(cleanCountryCode("998")).toBe("998");
    expect(cleanCountryCode("+998")).toBe("998");
    expect(cleanCountryCode(7)).toBe("7");
    expect(cleanCountryCode("")).toBeNull();
    expect(cleanCountryCode(null)).toBeNull();
    expect(cleanCountryCode("99999")).toBeNull();
    expect(cleanCountryCode({})).toBeNull();
  });
});
