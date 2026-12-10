import { describe, expect, it } from "vitest";

import { houseCards, parseHouses } from "@/lib/houses";

const LABELS = { rooms: "{n} xona", months: "{n} oygacha" };
const MEDIA = "https://media.example.uz";

const API = {
  types: [
    {
      code: "small",
      name: "Kichik uy",
      description: "Dala hovli uchun",
      area_m2: "60.00",
      rooms: 2,
      floors: 1,
      price_from: "18000.00",
      currency: "USD",
      options: [],
      photos: ["tenants/t/public/a.jpg"],
    },
    {
      code: "family",
      name: "Oilaviy uy",
      description: "",
      area_m2: "0",
      rooms: 0,
      floors: 1,
      price_from: "0.00",
      currency: "USD",
      options: [],
      photos: [],
    },
  ],
  plans: [
    { code: "p12", name: "12 oy", months: 12, house_type: null },
    { code: "p24", name: "24 oy", months: 24, house_type: "small" },
  ],
};

describe("modulli uy kartalari", () => {
  it("katalogdagi turdan karta: maydon, narx, xona, bo'lib to'lash va surat", () => {
    const [small, family] = houseCards(parseHouses(API), [], "uz", MEDIA, LABELS);
    expect(small).toMatchObject({
      name: "Kichik uy",
      text: "Dala hovli uchun · 2 xona",
      area: "60",
      installment: "24 oygacha",
      imageUrl: `${MEDIA}/tenants/t/public/a.jpg`,
    });
    expect(small?.price).toMatch(/18[\s ]000/);
    // Bo'sh qiymatlar ko'rsatilmaydi, umumiy reja barcha turlarga tegishli
    expect(family).toEqual({ name: "Oilaviy uy", installment: "12 oygacha" });
  });

  it("katalog bo'sh bo'lsa — sayt kontenti kartalari, u ham bo'lmasa — hech narsa", () => {
    const empty = parseHouses({});
    expect(houseCards(empty, [{ name: "Panel kartasi" }], "uz", MEDIA, LABELS)).toEqual([
      { name: "Panel kartasi" },
    ]);
    expect(houseCards(empty, [], "uz", MEDIA, LABELS)).toEqual([]);
  });

  it("buzilgan javob qatorlari tashlab yuboriladi", () => {
    const parsed = parseHouses({
      types: [{ code: "x" }, null, { code: "ok", name: "Uy", currency: "usd" }],
      plans: "x",
    });
    expect(parsed.types).toHaveLength(1);
    expect(parsed.types[0]?.currency).toBe("");
    expect(parsed.plans).toEqual([]);
  });
});
