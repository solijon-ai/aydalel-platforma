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
  }, [lang]);
  const value = useMemo<I18nValue>(
    () => ({
      lang,
      t: (key, params) => translate(lang, key, params),
      pick: (v) => pickText(v, lang),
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
