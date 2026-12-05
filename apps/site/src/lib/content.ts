/**
 * Sayt sozlamalari (`site`) va kontent bloklari (`content`) — paneldan boshqariladi (CLAUDE.md 9).
 * API'dagi erkin JSON shu yerda turlarga keltiriladi; yo'q yoki noto'g'ri maydon o'rniga
 * lug'atdagi standart matn ishlatiladi. Tuzilmalar README.md'da hujjatlangan.
 */

import type { Dictionary } from "./i18n";
import type { Locale } from "./i18n/locales";

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

/** Matn yoki `{uz, ru, en, ...}` ko'rinishidagi tarjimalar → joriy tildagi matn. */
export function localizedText(value: unknown, lang: Locale): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number") return String(value);
  const map = record(value);
  for (const key of [lang, "uz", "en", "ru"]) {
    const candidate = map[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return undefined;
}

/** Faqat http(s) havolalar (javascript:, data: va h.k. rad etiladi). */
export function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function num(value: unknown): number | undefined {
  const parsed = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

function list(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function strings(value: unknown, lang: Locale): string[] {
  return Array.isArray(value)
    ? value.map((v) => localizedText(v, lang)).filter((v): v is string => Boolean(v))
    : [];
}

// ---------------------------------------------------------------- site sozlamalari

export interface TrustNumber {
  value: string;
  label: string;
}

export interface MapPoint {
  name: string;
  city?: string;
  lat: number;
  lng: number;
  status?: string;
}

export interface SiteSettings {
  phones: string[];
  email?: string;
  address?: string;
  hours?: string;
  /** Faqat raqamlar (wa.me uchun). */
  whatsapp?: string;
  telegramUrl?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  map?: { lat: number; lng: number; zoom: number };
  trust: TrustNumber[];
  catalogUrl?: string;
  logoUrl?: string;
  legalName?: string;
  projects: MapPoint[];
}

function handleUrl(value: unknown, base: string): string | undefined {
  const direct = safeUrl(value);
  if (direct) return direct;
  if (typeof value !== "string") return undefined;
  const handle = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_.]{2,64}$/.test(handle) ? `${base}${handle}` : undefined;
}

export function whatsappDigits(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const raw = String(value);
  const fromUrl = raw.match(/wa\.me\/(\d+)/);
  const digits = (fromUrl?.[1] ?? raw).replace(/\D/g, "");
  return digits.length >= 9 && digits.length <= 15 ? digits : undefined;
}

export function whatsappLink(digits: string | undefined, text?: string): string | undefined {
  if (!digits) return undefined;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function telLink(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

function mapPoints(value: unknown, lang: Locale): MapPoint[] {
  return list(value)
    .map((item) => {
      const lat = num(item.lat);
      const lng = num(item.lng ?? item.lon);
      if (lat === undefined || lng === undefined) return null;
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
      const point: MapPoint = { name: localizedText(item.name, lang) ?? "", lat, lng };
      const city = localizedText(item.city, lang);
      if (city) point.city = city;
      if (typeof item.status === "string") point.status = item.status;
      return point;
    })
    .filter((p): p is MapPoint => p !== null)
    .slice(0, 300);
}

export function parseSiteSettings(site: unknown, lang: Locale): SiteSettings {
  const raw = record(site);
  const phoneValues = Array.isArray(raw.phones) ? raw.phones : [raw.phones ?? raw.phone];
  const phones = phoneValues
    .filter((p): p is string => typeof p === "string" && /\d{5,}/.test(p.replace(/\D/g, "")))
    .map((p) => p.trim())
    .slice(0, 6);
  const settings: SiteSettings = { phones, trust: [], projects: mapPoints(raw.projects, lang) };
  if (typeof raw.email === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw.email.trim())) {
    settings.email = raw.email.trim();
  }
  const address = localizedText(raw.address, lang);
  if (address) settings.address = address;
  const hours = localizedText(raw.hours, lang);
  if (hours) settings.hours = hours;
  const wa = whatsappDigits(raw.whatsapp);
  if (wa) settings.whatsapp = wa;
  const telegram = handleUrl(raw.telegram, "https://t.me/");
  if (telegram) settings.telegramUrl = telegram;
  const instagram = handleUrl(raw.instagram, "https://www.instagram.com/");
  if (instagram) settings.instagramUrl = instagram;
  const facebook = handleUrl(raw.facebook, "https://www.facebook.com/");
  if (facebook) settings.facebookUrl = facebook;
  const youtube = safeUrl(raw.youtube);
  if (youtube) settings.youtubeUrl = youtube;
  const map = record(raw.map);
  const lat = num(map.lat);
  const lng = num(map.lng ?? map.lon);
  if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    settings.map = { lat, lng, zoom: Math.min(Math.max(num(map.zoom) ?? 14, 3), 18) };
  }
  settings.trust = list(raw.trust)
    .map((item) => ({
      value: localizedText(item.value, lang) ?? "",
      label: localizedText(item.label, lang) ?? "",
    }))
    .filter((t) => t.value && t.label)
    .slice(0, 6);
  const catalogUrl = safeUrl(raw.catalog_url);
  if (catalogUrl) settings.catalogUrl = catalogUrl;
  const logoUrl = safeUrl(raw.logo_url);
  if (logoUrl) settings.logoUrl = logoUrl;
  const legalName = localizedText(raw.legal_name, lang);
  if (legalName) settings.legalName = legalName;
  return settings;
}

// ---------------------------------------------------------------- kontent bloklari

function block(content: unknown, key: string): Json {
  return record(record(content)[key]);
}

function text(source: Json, key: string, lang: Locale, fallback: string): string {
  return localizedText(source[key], lang) ?? fallback;
}

export interface HeroBlock {
  title: string;
  /** H1 ichidagi kalit so'zli qator (shior ostida): mahsulot turlari */
  keywords: string;
  subtitle: string;
  ctaPrice: string;
  ctaWhatsapp: string;
  videoUrl?: string;
  posterUrl?: string;
}

export function heroBlock(content: unknown, lang: Locale, dict: Dictionary): HeroBlock {
  const b = block(content, "home.hero");
  const hero: HeroBlock = {
    title: text(b, "title", lang, dict.hero.title),
    keywords: text(b, "keywords", lang, dict.hero.h1Keywords),
    subtitle: text(b, "subtitle", lang, dict.hero.subtitle),
    ctaPrice: text(b, "cta_price", lang, dict.hero.ctaPrice),
    ctaWhatsapp: text(b, "cta_whatsapp", lang, dict.hero.ctaWhatsapp),
  };
  const video = safeUrl(b.video_url);
  if (video) hero.videoUrl = video;
  const poster = safeUrl(b.poster_url);
  if (poster) hero.posterUrl = poster;
  return hero;
}

export interface SectionText {
  title: string;
  subtitle: string;
}

export function sectionText(
  content: unknown,
  key: string,
  lang: Locale,
  fallback: SectionText,
): SectionText {
  const b = block(content, key);
  return {
    title: text(b, "title", lang, fallback.title),
    subtitle: text(b, "subtitle", lang, fallback.subtitle),
  };
}

export interface Step {
  title: string;
  text: string;
}

export interface StoryBlock {
  eyebrow: string;
  title: string;
  subtitle: string;
  /** Har doim lug'atdagi bosqichlar soni (sahna kadrlari shunga bog'langan); matni almashtiriladi. */
  stages: Step[];
}

/** "Bitta tosh hikoyasi": `home.story` → `{ eyebrow, title, subtitle, items: [{ title, text }] }`. */
export function storyBlock(content: unknown, lang: Locale, dict: Dictionary): StoryBlock {
  const b = block(content, "home.story");
  const items = list(b.items);
  return {
    eyebrow: text(b, "eyebrow", lang, dict.story.eyebrow),
    title: text(b, "title", lang, dict.story.title),
    subtitle: text(b, "subtitle", lang, dict.story.subtitle),
    stages: dict.story.stages.map((stage, index) => {
      const item = items[index] ?? {};
      return {
        title: localizedText(item.title, lang) ?? stage.title,
        text: localizedText(item.text, lang) ?? stage.text,
      };
    }),
  };
}

export interface FaqItem {
  q: string;
  a: string;
}

export function faqBlock(
  content: unknown,
  lang: Locale,
  dict: Dictionary,
): { title: string; items: FaqItem[] } {
  const b = block(content, "home.faq");
  const items = list(b.items)
    .map((item) => ({
      q: localizedText(item.q, lang) ?? "",
      a: localizedText(item.a, lang) ?? "",
    }))
    .filter((f) => f.q && f.a)
    .slice(0, 30);
  return {
    title: text(b, "title", lang, dict.faq.title),
    items: items.length ? items : dict.faq.items,
  };
}

export interface ExportBlock {
  title: string;
  text: string;
  minOrder: string;
  containerM2: number;
  containerT: number;
  markets: string[];
}

export function exportBlock(content: unknown, lang: Locale, dict: Dictionary): ExportBlock {
  const b = block(content, "home.export");
  return {
    title: text(b, "title", lang, dict.export.title),
    text: text(b, "text", lang, dict.export.text),
    minOrder: text(b, "min_order", lang, dict.export.minOrderValue),
    containerM2: num(b.container_m2) ?? 500,
    containerT: num(b.container_t) ?? 25,
    markets: strings(b.markets, lang),
  };
}

export interface PartnersBlock {
  title: string;
  text: string;
  perks: string[];
  cta: string;
}

export function partnersBlock(content: unknown, lang: Locale, dict: Dictionary): PartnersBlock {
  const b = block(content, "home.partners");
  const perks = strings(b.perks, lang).slice(0, 8);
  return {
    title: text(b, "title", lang, dict.partners.title),
    text: text(b, "text", lang, dict.partners.text),
    perks: perks.length ? perks : dict.partners.perks,
    cta: text(b, "cta", lang, dict.partners.cta),
  };
}

export interface HouseItem {
  name: string;
  text?: string;
  area?: string;
  price?: string;
  installment?: string;
  imageUrl?: string;
}

export function housesBlock(
  content: unknown,
  lang: Locale,
  dict: Dictionary,
): { title: string; subtitle: string; items: HouseItem[] } {
  const b = block(content, "home.houses");
  const items = list(b.items)
    .map((item) => {
      const house: HouseItem = { name: localizedText(item.name, lang) ?? "" };
      const description = localizedText(item.text, lang);
      if (description) house.text = description;
      const area = localizedText(item.area_m2, lang);
      if (area) house.area = area;
      const price = localizedText(item.price_from, lang);
      if (price) house.price = price;
      const installment = localizedText(item.installment, lang);
      if (installment) house.installment = installment;
      const image = safeUrl(item.image_url);
      if (image) house.imageUrl = image;
      return house;
    })
    .filter((h) => h.name)
    .slice(0, 12);
  return {
    title: text(b, "title", lang, dict.houses.title),
    subtitle: text(b, "subtitle", lang, dict.houses.subtitle),
    items: items.length ? items : dict.houses.defaultItems,
  };
}

export interface Option {
  code: string;
  label: string;
}

export interface CalculatorBlock {
  title: string;
  subtitle: string;
  thicknesses: number[];
  finishes: Option[];
  /** "Mening uyim": kesish va siniq uchun zaxira foizi (bo'lmasa — `DEFAULT_WASTE_PERCENT`). */
  wastePercent?: number;
}

const DEFAULT_THICKNESSES = [1.8, 2, 3, 4, 5, 6, 8];

export function calculatorBlock(content: unknown, lang: Locale, dict: Dictionary): CalculatorBlock {
  const b = block(content, "home.calculator");
  const thicknesses = (Array.isArray(b.thicknesses) ? b.thicknesses : [])
    .map(num)
    .filter((n): n is number => n !== undefined && n > 0 && n <= 50)
    .slice(0, 20);
  const finishes = list(b.finishes)
    .map((item) => ({
      code: typeof item.code === "string" ? item.code : "",
      label: localizedText(item.label, lang) ?? "",
    }))
    .filter((f) => f.code && f.label);
  const result: CalculatorBlock = {
    title: text(b, "title", lang, dict.calculator.title),
    subtitle: text(b, "subtitle", lang, dict.calculator.subtitle),
    thicknesses: thicknesses.length ? thicknesses : DEFAULT_THICKNESSES,
    finishes: finishes.length
      ? finishes
      : Object.entries(dict.finishes).map(([code, label]) => ({ code, label })),
  };
  const waste = num(b.waste_percent);
  if (waste !== undefined && waste >= 0 && waste <= 50) result.wastePercent = waste;
  return result;
}

export interface ViewerVariant {
  name: string;
  color: string;
  /** Ikkinchi (dog') rang. */
  speckle: string;
  /** Mahsulotning `stone_type` atributi kodi (galereyada rangni moslash uchun). */
  code?: string;
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_VARIANTS: ViewerVariant[] = [
  { name: "Ko'k saroy", color: "#7d8a96", speckle: "#2f3740", code: "kok_saroy" },
  { name: "Black Diamond", color: "#22252a", speckle: "#8a8f96", code: "black_diamond" },
  { name: "B nav", color: "#b8b2a8", speckle: "#5d5850" },
];

export function viewerBlock(
  content: unknown,
  lang: Locale,
  dict: Dictionary,
): SectionText & { variants: ViewerVariant[] } {
  const b = block(content, "home.viewer");
  const variants = list(b.variants)
    .map((item) => {
      const variant: ViewerVariant = {
        name: localizedText(item.name, lang) ?? "",
        color: typeof item.color === "string" && COLOR_RE.test(item.color) ? item.color : "",
        speckle:
          typeof item.speckle === "string" && COLOR_RE.test(item.speckle)
            ? item.speckle
            : "#333333",
      };
      if (typeof item.code === "string" && /^[\w-]{1,64}$/.test(item.code))
        variant.code = item.code;
      return variant;
    })
    .filter((v) => v.name && v.color)
    .slice(0, 8);
  return {
    title: text(b, "title", lang, dict.viewer.title),
    subtitle: text(b, "subtitle", lang, dict.viewer.subtitle),
    variants: variants.length ? variants : DEFAULT_VARIANTS,
  };
}

export function projectsBlock(
  content: unknown,
  lang: Locale,
  dict: Dictionary,
  fallbackPoints: MapPoint[],
): SectionText & { items: MapPoint[] } {
  const b = block(content, "home.projects");
  const items = mapPoints(b.items, lang);
  return {
    title: text(b, "title", lang, dict.projects.title),
    subtitle: text(b, "subtitle", lang, dict.projects.subtitle),
    items: items.length ? items : fallbackPoints,
  };
}

export function privacyBlock(
  content: unknown,
  lang: Locale,
  dict: Dictionary,
): { title: string; sections: Step[] } {
  const b = block(content, "privacy");
  const sections = list(b.sections)
    .map((item) => ({
      title: localizedText(item.title, lang) ?? "",
      text: localizedText(item.text, lang) ?? "",
    }))
    .filter((s) => s.title && s.text);
  return {
    title: text(b, "title", lang, dict.privacy.title),
    sections: sections.length ? sections : dict.privacy.sections,
  };
}

// ---------------------------------------------------------------- narx va rasm

/** `{"USD": "30.00"}` → asosiy valyutadagi (yoki birinchi) narx. Float'ga o'girilmaydi. */
export function pickPrice(
  prices: Record<string, string>,
  preferred: string,
): { currency: string; amount: string } | null {
  const amount = prices[preferred];
  if (amount !== undefined) return { currency: preferred, amount };
  const first = Object.entries(prices)[0];
  return first ? { currency: first[0], amount: first[1] } : null;
}

// Brauzerlar (Chrome ham) `uz` uchun to'liq CLDR ma'lumotiga ega emas: "$ 1,234.50" chiqaradi,
// Node esa "1 234,50 US$". Natija server va brauzerda bir xil bo'lishi (hydration) va o'zbekcha
// to'g'ri ko'rinishi uchun `uz` qo'lda formatlanadi; qolgan tillar Intl orqali.
const UZ_CURRENCY: Record<string, string> = {
  USD: "US$",
  UZS: "so'm",
  EUR: "€",
  CNY: "CN¥",
  TRY: "TRY",
};

/** Rus tilida qidiruvda "сум" yoziladi ("UZS" emas); boshqa valyutalar Intl'ga qoladi. */
const RU_CURRENCY: Record<string, string> = {
  UZS: "сум",
};

function formatUz(value: string | number, maxFraction: number): string {
  // Satr ustida (float'siz): "1234567.505" → "1 234 567,51".
  const raw = String(value).trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!m) return raw;
  let int = m[2] ?? "0";
  let frac = m[3] ?? "";
  if (frac.length > maxFraction) {
    const scaled =
      BigInt(int + frac.slice(0, maxFraction)) + (Number(frac[maxFraction]) >= 5 ? 1n : 0n);
    const digits = scaled.toString().padStart(maxFraction + 1, "0");
    int = maxFraction ? digits.slice(0, -maxFraction) : digits;
    frac = maxFraction ? digits.slice(-maxFraction) : "";
  }
  frac = frac.replace(/0+$/, "");
  int = int.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const zero = /^0$/.test(int) && !frac;
  return (m[1] && !zero ? "-" : "") + int + (frac ? `,${frac}` : "");
}

/** Oddiy son (qalinlik, m², kg) — server va brauzerda bir xil. */
export function formatNumber(value: string | number, intlLocale: string, maxFraction = 3): string {
  if (intlLocale.startsWith("uz")) return formatUz(value, maxFraction);
  return new Intl.NumberFormat(intlLocale, { maximumFractionDigits: maxFraction }).format(
    value as Intl.StringNumericLiteral,
  );
}

export function formatMoney(amount: string, currency: string, intlLocale: string): string {
  if (intlLocale.startsWith("uz")) {
    return `${formatUz(amount, 2)}\u00a0${UZ_CURRENCY[currency] ?? currency}`;
  }
  const ruLabel = intlLocale.startsWith("ru") ? RU_CURRENCY[currency] : undefined;
  if (ruLabel) {
    // Rus guruhlashi ham NBSP + vergul \u2014 formatUz bilan bir xil, brauzer ICU'siga bog'liq emas
    return `${formatUz(amount, 2)}\u00a0${ruLabel}`;
  }
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(amount as Intl.StringNumericLiteral);
  } catch {
    return `${amount} ${currency}`;
  }
}

/** API'dagi rasm: to'liq URL yoki ombor kaliti (`NEXT_PUBLIC_MEDIA_URL` bilan birlashtiriladi). */
export function photoUrl(key: string, mediaBase: string): string | undefined {
  const absolute = safeUrl(key);
  if (absolute) return absolute;
  if (!mediaBase || !key || key.includes("..")) return undefined;
  return `${mediaBase}/${key.replace(/^\/+/, "")}`;
}
