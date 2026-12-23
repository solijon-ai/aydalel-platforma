/**
 * Sayt va hujjatlardagi aloqa ma'lumotlari (`settings.site`): forma ↔ sozlama o'girishlari.
 * Sof funksiyalar — komponent `features/siteContacts.tsx` da.
 */

export type Site = Record<string, unknown>;

export interface SiteContactsDraft {
  phones: string;
  whatsapp: string;
  telegram: string;
  instagram: string;
  facebook: string;
  youtube: string;
  email: string;
  address: string;
  hours: string;
}

/** Matn yoki tarjima qilingan qiymat ({uz, ru, …}) dan shu tildagi satr. */
function textOf(value: unknown, lang: string): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const picked = record[lang] ?? Object.values(record)[0];
    return typeof picked === "string" ? picked : "";
  }
  return "";
}

export function toDraft(site: Site, lang: string): SiteContactsDraft {
  const raw = site.phones ?? site.phone;
  const phones = (Array.isArray(raw) ? raw : [raw]).filter(
    (p): p is string => typeof p === "string" && p.trim() !== "",
  );
  const str = (key: string) => (typeof site[key] === "string" ? (site[key] as string) : "");
  return {
    phones: phones.join("\n"),
    whatsapp: str("whatsapp"),
    telegram: str("telegram"),
    instagram: str("instagram"),
    facebook: str("facebook"),
    youtube: str("youtube"),
    email: str("email"),
    address: textOf(site.address, lang),
    hours: textOf(site.hours, lang),
  };
}

/** Tarjimali maydonda faqat shu til o'zgaradi, boshqa tillardagi matn saqlanadi. */
function mergeText(previous: unknown, value: string, lang: string): unknown {
  const text = value.trim();
  if (previous && typeof previous === "object") {
    const next = { ...(previous as Record<string, unknown>) };
    if (text) next[lang] = text;
    else delete next[lang];
    return next;
  }
  return text;
}

/**
 * Forma → `settings.site`. Boshqa kalitlar (xarita, ishonch raqamlari, loyihalar) o'zgarmaydi;
 * bo'sh qoldirilgan maydon o'chiriladi.
 */
export function applyDraft(site: Site, draft: SiteContactsDraft, lang: string): Site {
  const next: Site = { ...site };
  delete next.phone;
  const phones = draft.phones
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (phones.length) next.phones = phones;
  else delete next.phones;
  for (const key of [
    "whatsapp",
    "telegram",
    "instagram",
    "facebook",
    "youtube",
    "email",
  ] as const) {
    const value = draft[key].trim();
    if (value) next[key] = value;
    else delete next[key];
  }
  for (const key of ["address", "hours"] as const) {
    const merged = mergeText(site[key], draft[key], lang);
    const empty =
      merged === "" || (typeof merged === "object" && Object.keys(merged as object).length === 0);
    if (empty) delete next[key];
    else next[key] = merged;
  }
  return next;
}

/** Mijoz bog'lana oladigan kamida bitta kanal bormi (saytda tugma/raqam ko'rinadimi). */
export function hasDirectChannel(draft: SiteContactsDraft): boolean {
  return [draft.phones, draft.whatsapp, draft.telegram].some((v) => v.trim() !== "");
}
