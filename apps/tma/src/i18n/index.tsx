import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { LocalizedText } from "../api/types";
import { humanizeCode } from "../lib/labels";
import type { Lang } from "../lib/money";
import { en } from "./en";
import { ru } from "./ru";
import { uz, type MessageKey } from "./uz";

export type { MessageKey };

const DICTS: Record<Lang, Record<MessageKey, string>> = { uz, ru, en };
const OVERRIDE_KEY = "tma.lang";

/** MDH tillari — ilova ruscha ochiladi. */
const RU_REGION = new Set(["kk", "ky", "tg", "be", "uk", "hy", "ka", "mn", "az", "tk"]);

/**
 * Telegram/brauzer tilidan ilova tili: `uz`, `ru`, `en` o'zi; MDH tillari → `ru`; boshqa har
 * qanday til (Yevropa, Xitoy, Turkiya...) → `en`; til noma'lum bo'lsa → `uz`.
 */
export function normalizeLang(value: string | null | undefined): Lang {
  const v = (value || "").toLowerCase().split(/[-_]/)[0] ?? "";
  if (!v) return "uz";
  if (v === "uz" || v === "ru" || v === "en") return v;
  return RU_REGION.has(v) ? "ru" : "en";
}

export type Params = Record<string, string | number>;

export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const template = DICTS[lang][key] ?? uz[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    params[name] !== undefined ? String(params[name]) : m,
  );
}

/** JSONB nom (`{"uz": ..., "ru": ...}`) dan joriy tildagisini olish. */
export function pickText(value: LocalizedText, lang: Lang): string {
  if (!value) return "";
  return (
    value[lang] || value.uz || value.ru || value.en || Object.values(value).find(Boolean) || ""
  );
}

/** Tilga bog'liq ro'yxat (`{"uz": [...], "ru": [...]}`): joriy til, bo'lmasa uz → ru → en → istalgani. */
export function pickList(
  value: Record<string, string[] | undefined> | null | undefined,
  lang: Lang,
): string[] {
  if (!value) return [];
  for (const key of [lang, "uz", "ru", "en", ...Object.keys(value)]) {
    const list = value[key];
    const filled = Array.isArray(list) ? list.filter((v) => typeof v === "string" && v.trim()) : [];
    if (filled.length) return filled;
  }
  return [];
}

/**
 * Ichki kod (rol, mijoz turi, mashina...) yorlig'i: lug'atda `<prefix>.<code>` bo'lsa tarjimasi,
 * bo'lmasa kodning o'qiladigan ko'rinishi ("sales_head" → "Sales head").
 */
export function codeLabel(lang: Lang, prefix: string, code: string | null | undefined): string {
  if (!code) return "";
  const key = `${prefix}.${code}`;
  return Object.hasOwn(uz, key) ? translate(lang, key as MessageKey) : humanizeCode(code);
}

function readOverride(): Lang | null {
  try {
    const v = localStorage.getItem(OVERRIDE_KEY);
    return v ? normalizeLang(v) : null;
  } catch {
    return null;
  }
}

interface I18nValue {
  lang: Lang;
  t: (key: MessageKey, params?: Params) => string;
  pick: (value: LocalizedText) => string;
  /** Ichki kod yorlig'i (`tc("role", "manager")`): tarjima bo'lmasa — o'qiladigan kod. */
  tc: (prefix: string, code: string | null | undefined) => string;
  /** Foydalanuvchi tanlovi (eslab qolinadi). */
  setLang: (lang: Lang) => void;
  /** Serverdagi `me.locale` — faqat foydalanuvchi o'zi tanlamagan bo'lsa qo'llanadi. */
  applyServerLocale: (locale: string | null | undefined) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const first = readOverride() ?? initial;
    currentLang.value = first;
    return first;
  });

  const setLang = useCallback((next: Lang) => {
    try {
      localStorage.setItem(OVERRIDE_KEY, next);
    } catch {
      // eslab qolinmaydi
    }
    document.documentElement.lang = next;
    currentLang.value = next;
    setLangState(next);
  }, []);

  const applyServerLocale = useCallback((locale: string | null | undefined) => {
    if (readOverride() || !locale) return;
    const next = normalizeLang(locale);
    document.documentElement.lang = next;
    currentLang.value = next;
    setLangState(next);
  }, []);

  useLayoutEffect(() => {
    currentLang.value = lang;
    // <html lang> ilova tiliga ergashadi (ekran o'quvchi, defis, shrift tanlovi).
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18nValue>(
    () => ({
      lang,
      t: (key, params) => translate(lang, key, params),
      pick: (v) => pickText(v, lang),
      tc: (prefix, code) => codeLabel(lang, prefix, code),
      setLang,
      applyServerLocale,
    }),
    [lang, setLang, applyServerLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("I18nProvider yo'q");
  return ctx;
}

/** Joriy til (API `Accept-Language` uchun) — React'dan tashqarida o'qiladi. */
export const currentLang = { value: "uz" as Lang };
