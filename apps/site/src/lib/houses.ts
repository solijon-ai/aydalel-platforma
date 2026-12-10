/**
 * Modulli uylar (7.18) sayt uchun: uy turlari panelning "Katalog → Uylar" bo'limidan (faqat
 * "saytda ko'rsatish" belgilanganlari, `GET /public/{slug}/houses`). Sof funksiyalar — testlanadi.
 */

import { formatMoney, photoUrl, type HouseItem } from "./content";
import { format } from "./i18n";
import { INTL_LOCALE, type Locale } from "./i18n/locales";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** Modulli uy turi (panel → Katalog → Uylar, "saytda ko'rsatish" belgisi bilan). */
export interface PublicHouseType {
  code: string;
  name: string;
  description: string;
  area_m2: string;
  rooms: number;
  floors: number;
  price_from: string;
  currency: string;
  photos: string[];
}

export interface PublicHousePlan {
  code: string;
  name: string;
  months: number;
  /** Faqat shu turga tegishli reja; `null` — barcha turlar uchun */
  house_type: string | null;
}

export interface PublicHouses {
  types: PublicHouseType[];
  plans: PublicHousePlan[];
}

export function parseHouses(value: unknown): PublicHouses {
  const raw = asRecord(value);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const types = (Array.isArray(raw.types) ? raw.types : [])
    .map(asRecord)
    .filter((t) => typeof t.code === "string" && typeof t.name === "string" && t.name)
    .map((t) => ({
      code: t.code as string,
      name: t.name as string,
      description: str(t.description),
      area_m2: str(t.area_m2),
      rooms: num(t.rooms),
      floors: num(t.floors),
      price_from: str(t.price_from),
      currency: /^[A-Z]{3}$/.test(str(t.currency)) ? str(t.currency) : "",
      photos: asStrings(t.photos),
    }));
  const plans = (Array.isArray(raw.plans) ? raw.plans : [])
    .map(asRecord)
    .filter((p) => typeof p.code === "string" && typeof p.name === "string" && p.name)
    .map((p) => ({
      code: p.code as string,
      name: p.name as string,
      months: num(p.months),
      house_type: typeof p.house_type === "string" ? p.house_type : null,
    }));
  return { types, plans };
}

/** "60.00" → "60", "72.50" → "72,5" (til bo'yicha) */
function formatArea(value: string, lang: Locale): string {
  const n = Number(value);
  if (!value || !Number.isFinite(n) || n <= 0) return "";
  return new Intl.NumberFormat(INTL_LOCALE[lang], { maximumFractionDigits: 1 }).format(n);
}

/**
 * Bosh sahifadagi uy kartalari: avval panel katalogidagi turlar; ular yo'q bo'lsa — sayt kontenti
 * blokidagi kartalar (`home.houses.items`); u ham bo'lmasa — kartalar ko'rsatilmaydi (to'qima
 * bilan "namuna" karta foydalanuvchiga hech narsa aytmaydi).
 */
export function houseCards(
  houses: PublicHouses,
  contentItems: HouseItem[],
  lang: Locale,
  mediaBase: string,
  labels: { rooms: string; months: string },
): HouseItem[] {
  if (!houses.types.length) return contentItems;
  return houses.types.map((type) => {
    const card: HouseItem = { name: type.name };
    const facts = [type.description, type.rooms ? format(labels.rooms, { n: type.rooms }) : ""]
      .filter(Boolean)
      .join(" · ");
    if (facts) card.text = facts;
    const area = formatArea(type.area_m2, lang);
    if (area) card.area = area;
    if (type.price_from && Number(type.price_from) > 0 && type.currency) {
      card.price = formatMoney(type.price_from, type.currency, INTL_LOCALE[lang]);
    }
    const months = houses.plans
      .filter((plan) => plan.house_type === null || plan.house_type === type.code)
      .map((plan) => plan.months)
      .filter((m) => m > 0);
    if (months.length) card.installment = format(labels.months, { n: Math.max(...months) });
    const photo = type.photos.map((key) => photoUrl(key, mediaBase)).find(Boolean);
    if (photo) card.imageUrl = photo;
    return card;
  });
}
