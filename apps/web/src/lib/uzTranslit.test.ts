import { describe, expect, it } from "vitest";
import { isUzCyrillic, uzCyrToLat, uzDisplay } from "./uzTranslit";

describe("uzCyrToLat", () => {
  it("o'zbek harflari: ў қ ғ ҳ ш ч", () => {
    expect(uzCyrToLat("Тошкент вилояти")).toBe("Toshkent viloyati");
    expect(uzCyrToLat("Қорақалпоғистон Республикаси")).toBe("Qoraqalpog'iston Respublikasi");
    expect(uzCyrToLat("Сурхандарё вилояти")).toBe("Surxandaryo viloyati");
    expect(uzCyrToLat("йўл ҳудуди, чиқиш")).toBe("yo'l hududi, chiqish");
  });

  it("е so'z boshida va unlidan keyin — ye, ц — s/ts", () => {
    expect(uzCyrToLat("ер ва еталар")).toBe("yer va yetalar");
    expect(uzCyrToLat("оилае")).toBe("oilaye");
    expect(uzCyrToLat("съезд")).toBe("s'yezd");
    expect(uzCyrToLat("цемент, милиция")).toBe("sement, militsiya");
  });

  it("ё ю я, ъ — tutuq belgisi, ь tushib qoladi", () => {
    expect(uzCyrToLat("Ёшлар юрти ярмаркаси")).toBe("Yoshlar yurti yarmarkasi");
    expect(uzCyrToLat("таъмирлаш")).toBe("ta'mirlash");
    expect(uzCyrToLat("автомобиль")).toBe("avtomobil");
  });

  it("katta harflar: so'z boshida Sh, butun so'z katta bo'lsa SH", () => {
    expect(uzCyrToLat("Шаҳар")).toBe("Shahar");
    expect(uzCyrToLat("ШАҲАР ҲОКИМЛИГИ ДУК")).toBe("SHAHAR HOKIMLIGI DUK");
    expect(uzCyrToLat("Чилонзор")).toBe("Chilonzor");
  });

  it("lotin, raqam va belgilar o'zgarmaydi", () => {
    expect(uzCyrToLat('"UMS" MChJ, 101-уй')).toBe('"UMS" MChJ, 101-uy');
  });
});

describe("isUzCyrillic", () => {
  it("o'zbek kirill matnni taniydi", () => {
    expect(isUzCyrillic("Тошкент вилояти")).toBe(true);
    expect(isUzCyrillic("Давлат активларини бошкариш бошкармаси")).toBe(true);
    expect(isUzCyrillic("Вилоят хокимлиги ягона буюртмачи хизмати инженеринг компанияси")).toBe(
      true,
    );
    expect(isUzCyrillic("Брусчатка")).toBe(true);
  });

  it("rus matn va lotinni o'zbek kirill demaydi", () => {
    expect(isUzCyrillic("Самаркандская область")).toBe(false);
    expect(isUzCyrillic("Сырдарьинская область")).toBe(false);
    expect(isUzCyrillic("город Ташкент")).toBe(false);
    expect(isUzCyrillic("Инжиниринговая компания СЕЗ СМ РК")).toBe(false);
    expect(isUzCyrillic("Toshkent viloyati")).toBe(false);
  });
});

describe("uzDisplay", () => {
  it("faqat o'zbek panelida va faqat o'zbek kirill matnni o'giradi", () => {
    expect(uzDisplay("Тошкент вилояти", "uz")).toBe("Toshkent viloyati");
    expect(uzDisplay("Тошкент вилояти", "ru")).toBe("Тошкент вилояти");
    expect(uzDisplay("Самаркандская область", "uz")).toBe("Самаркандская область");
    expect(uzDisplay(null, "uz")).toBe(null);
  });
});
