import { describe, expect, it } from "vitest";

import { parseSiteSettings } from "@/lib/content";
import { categoryAnchor, footerCategories, footerPhones, footerSocials } from "@/lib/footer";
import en from "@/lib/i18n/dictionaries/en";
import ru from "@/lib/i18n/dictionaries/ru";
import tr from "@/lib/i18n/dictionaries/tr";
import uz from "@/lib/i18n/dictionaries/uz";
import zh from "@/lib/i18n/dictionaries/zh";

describe("categoryAnchor", () => {
  it("xavfsiz id", () => {
    expect(categoryAnchor("paving")).toBe("cat-paving");
    expect(categoryAnchor(" Granite Tiles/2 ")).toBe("cat-granite-tiles-2");
    expect(categoryAnchor("плитка")).toBe("cat-other");
  });
});

describe("footerCategories", () => {
  it("takrorlanmaydi, kod bo'yicha tartiblanadi, tenant nomi ustun", () => {
    const list = footerCategories(
      [
        { category: "paving", categoryName: null },
        { category: "curb", categoryName: "Bordyurlar" },
        { category: "paving", categoryName: "Bruschatka" },
        { category: null, categoryName: null },
      ],
      uz,
    );
    expect(list.map((c) => c.code)).toEqual(["curb", "paving"]);
    expect(list[0]?.label).toBe("Bordyurlar");
    expect(list[1]?.label).toBe("Bruschatka");
    expect(list[1]?.anchor).toBe("cat-paving");
  });
});

describe("footer aloqa", () => {
  it("bo'sh sozlamada hech narsa o'ylab topilmaydi", () => {
    const settings = parseSiteSettings({}, "uz");
    expect(footerPhones(settings)).toEqual([]);
    expect(footerSocials(settings)).toEqual([]);
  });

  it("faqat to'ldirilgan tarmoqlar", () => {
    const settings = parseSiteSettings(
      { phones: ["+998 90 123 45 67"], telegram: "aydalel", whatsapp: "+998901234567" },
      "uz",
    );
    expect(footerPhones(settings)).toEqual([
      { label: "+998 90 123 45 67", href: "tel:+998901234567" },
    ]);
    const labels = footerSocials(settings).map((l) => l.label);
    expect(labels).not.toContain("Instagram");
    expect(labels).toContain("WhatsApp");
  });
});

describe("lug'atlar: footer va slayder matnlari", () => {
  for (const [lang, dict] of Object.entries({ uz, ru, en, tr, zh })) {
    it(`${lang}: bo'sh emas`, () => {
      for (const value of [...Object.values(dict.footer), ...Object.values(dict.marquee)]) {
        expect(value.trim()).not.toBe("");
      }
    });
  }
});
