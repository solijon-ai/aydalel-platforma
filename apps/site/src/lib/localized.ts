/**
 * Mahsulot qaysi tillarda "o'z" matni bilan bor (sof funksiya, testlanadi).
 *
 * API tarjimasi bo'lmagan tilda mahsulot nomi inglizcha (yoki manba tildagi) nomga qaytadi. Bunday
 * sahifa (masalan `/tr/products/X` inglizcha sarlavha bilan) `/en` ning nusxasi bo'lib qoladi:
 * u hreflang klasteriga va sitemap'ga qo'shilmaydi, sahifaning o'zi esa `noindex, follow`.
 */

import { DEFAULT_LOCALE, LOCALES, type Locale } from "./i18n/locales";

/** Taqqoslash uchun asos: inglizcha nom (zaxira tili). */
export const FALLBACK_LOCALE: Locale = "en";

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

/**
 * `names` — har bir tildagi mahsulot nomi (mahsulot shu tilda topilmasa — yo'q).
 * `sourceLanguages` — tenant kontentni yuritadigan tillar (profil `languages`); ular har doim
 * o'ziniki hisoblanadi, nomi inglizchaga mos kelsa ham (masalan, "Black Diamond").
 * Qolgan tillar faqat nomi inglizchadan farq qilsa kiritiladi. Inglizcha nom noma'lum bo'lsa,
 * taqqoslab bo'lmaydi — mahsulot topilgan barcha tillar kiritiladi.
 */
export function localesWithOwnName(
  names: Partial<Record<Locale, string>>,
  sourceLanguages: readonly string[] = [],
): Locale[] {
  const base = names[FALLBACK_LOCALE];
  return LOCALES.filter((locale) => {
    const name = names[locale];
    if (name === undefined) return false;
    if (base === undefined) return true;
    if (locale === FALLBACK_LOCALE || locale === DEFAULT_LOCALE) return true;
    if (sourceLanguages.includes(locale)) return true;
    return normalize(name) !== normalize(base);
  });
}
