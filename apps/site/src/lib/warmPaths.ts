/**
 * Deploy'dan so'ng qayta yaratiladigan sahifalar (`/api/revalidate` → `infra/server/deploy.sh`).
 *
 * Docker build API'siz ketadi: oldindan yaratilgan har sahifa kompaniya ma'lumotisiz (suratsiz,
 * katalogsiz) chiqadi. Ro'yxatga kirmagan sahifaning birinchi tashrifchisi — ko'pincha qidiruv
 * roboti — aynan shu bo'sh nusxani oladi. Shuning uchun oldindan yaratiladigan yangi sahifa
 * qo'shilsa, shu yerga ham qo'shiladi. Mahsulot sahifalari kirmaydi (ular so'rov paytida yaratiladi),
 * `/rooms` ham — u qidiruvga yopiq sinov sahifasi.
 */

import { LOCALES } from "./i18n/locales";
import { LANDING_CODES, landingPath } from "./landings";

export const SITEMAP_PATH = "/sitemap.xml";

/** `/mebel` modul o'chiq kompaniyada 404 beradi — skript buni xato deb hisoblamaydi. */
export function warmPaths(): string[] {
  const pages = LOCALES.flatMap((lang) => [
    `/${lang}`,
    `/${lang}/products`,
    ...LANDING_CODES.map((code) => `/${lang}${landingPath(code, lang)}`),
    `/${lang}/mebel`,
    `/${lang}/privacy`,
  ]);
  return [...pages, SITEMAP_PATH];
}
