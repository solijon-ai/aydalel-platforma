import type { LandingCode } from "../../landings";

export interface LandingSection {
  title: string;
  /** Paragraflar (bo'sh bo'lishi mumkin) */
  text: string[];
  /** Ro'yxat (o'lchamlar, qo'llanish) — paragraflardan keyin */
  list?: string[];
  /** Ro'yxatdan keyingi paragraflar */
  after?: string[];
}

/**
 * Kategoriya sahifasi matni. Faqat tasdiqlangan faktlar: katalog (`docs/katalog`), sayt lug'atidagi
 * kompaniya ma'lumotlari va umumiy texnik bilim ("odatda ..."). Narx matnga yozilmaydi — API'dan.
 */
export interface LandingContent {
  /** Qisqa nom (menyu, footer, breadcrumb) */
  nav: string;
  /** `<title>` (brend shablon orqali qo'shiladi): ≤ 48 belgi */
  title: string;
  /** Meta tavsif: 110–160 belgi */
  description: string;
  h1: string;
  intro: string;
  sections: LandingSection[];
  faq: { q: string; a: string }[];
}

export type LandingDictionary = Record<LandingCode, LandingContent>;
