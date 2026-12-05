/**
 * Sayt pastki qismi (footer) uchun ma'lumot: katalog kategoriyalari va aloqa havolalari. Faqat
 * API'dan kelgan qiymatlar — bo'sh maydon ko'rsatilmaydi, hech narsa o'ylab topilmaydi.
 */

import { categoryLabel } from "./category";
import { telLink, whatsappLink, type SiteSettings } from "./content";
import type { Dictionary } from "./i18n";

/** Katalog sahifasidagi kategoriya bo'limining `id`si (footer va boshqa havolalar uchun). */
export function categoryAnchor(code: string): string {
  const slug = code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `cat-${slug || "other"}`;
}

export interface FooterCategory {
  code: string;
  label: string;
  anchor: string;
}

/** Katalogdagi kategoriyalar (katalog sahifasidagi tartibda — kod bo'yicha). */
export function footerCategories(
  catalog: { category: string | null; categoryName: string | null }[],
  dict: Pick<Dictionary, "categories">,
  limit = 8,
): FooterCategory[] {
  const names = new Map<string, string | null>();
  for (const product of catalog) {
    const code = product.category?.trim();
    if (!code) continue;
    if (!names.get(code)) names.set(code, product.categoryName);
  }
  return Array.from(names.keys())
    .sort()
    .flatMap((code) => {
      const label = categoryLabel(code, names.get(code), dict);
      return label ? [{ code, label, anchor: categoryAnchor(code) }] : [];
    })
    .slice(0, limit);
}

export interface FooterLink {
  label: string;
  href: string;
}

/** Messenjer va ijtimoiy tarmoq havolalari — faqat to'ldirilganlari. */
export function footerSocials(settings: SiteSettings): FooterLink[] {
  const wa = whatsappLink(settings.whatsapp);
  return [
    wa ? { label: "WhatsApp", href: wa } : null,
    settings.telegramUrl ? { label: "Telegram", href: settings.telegramUrl } : null,
    settings.instagramUrl ? { label: "Instagram", href: settings.instagramUrl } : null,
    settings.facebookUrl ? { label: "Facebook", href: settings.facebookUrl } : null,
    settings.youtubeUrl ? { label: "YouTube", href: settings.youtubeUrl } : null,
  ].filter((link): link is FooterLink => link !== null);
}

/** Telefonlar (tel: havola bilan). */
export function footerPhones(settings: SiteSettings): FooterLink[] {
  return settings.phones
    .map((phone) => phone.trim())
    .filter(Boolean)
    .map((phone) => ({ label: phone, href: telLink(phone) }));
}
