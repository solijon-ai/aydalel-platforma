"use client";

import * as React from "react";
import { setApiLanguage } from "@/api/client";
import { setUiLang } from "@/lib/uiContext";
import type { UiLang } from "@/lib/money";
import { detectUiLang } from "./detect";
import { en } from "./en";
import { humanize, interpolate, type MessageKey, type Messages, type Params } from "./messages";
import { ru } from "./ru";
import { uz } from "./uz";
import { zh } from "./zh";

export const LANGS: readonly UiLang[] = ["uz", "ru", "en", "zh"];
const DICTS: Record<UiLang, Messages> = { uz, ru, en, zh };
const STORAGE_KEY = "panel.lang";

export function isUiLang(value: unknown): value is UiLang {
  return value === "uz" || value === "ru" || value === "en" || value === "zh";
}

interface I18nValue {
  lang: UiLang;
  setLang: (lang: UiLang) => void;
  /** Tipli kalit */
  t: (key: MessageKey, params?: Params) => string;
  /** Dinamik kalit (enum qiymatlari, xato kodlari) — topilmasa fallback */
  tx: (key: string, params?: Params, fallback?: string) => string;
  /** `enum.<group>.<value>` */
  te: (group: string, value: string | null | undefined) => string;
  /** `field.<name>` */
  tf: (name: string) => string;
  /** Saqlangan til tanlovi bormi (yo'q bo'lsa — profil tili qo'llanadi) */
  hasStoredChoice: boolean;
  /** Profil tili (foydalanuvchi o'zi tanlamagan bo'lsa ishlatiladi, saqlanmaydi) */
  setDefaultLang: (lang: UiLang) => void;
}

const I18nContext = React.createContext<I18nValue | null>(null);

function readStored(): UiLang | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isUiLang(value) ? value : null;
  } catch {
    return null;
  }
}

/** Brauzer tili (birinchi kirishda, foydalanuvchi hali tanlamagan va profil tili yo'q). */
function readBrowserLang(): UiLang {
  return detectUiLang(typeof navigator === "undefined" ? [] : navigator.languages);
}

const noopSubscribe = () => () => undefined;

const listeners = new Set<() => void>();

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Saqlangan tanlov (brauzerda) — server render'da yo'q, shuning uchun external store.
  const stored = React.useSyncExternalStore(subscribe, readStored, () => null);
  const [sessionLang, setSessionLang] = React.useState<UiLang | null>(null);
  const [profileLang, setProfileLang] = React.useState<UiLang | null>(null);
  const browserLang = React.useSyncExternalStore(
    noopSubscribe,
    readBrowserLang,
    () => "uz" as UiLang,
  );
  const lang: UiLang = sessionLang ?? stored ?? profileLang ?? browserLang;
  const hasStoredChoice = sessionLang !== null || stored !== null;

  // Birinchi so'rovlardan oldin ham to'g'ri til yuborilsin.
  setApiLanguage(lang);
  setUiLang(lang);

  React.useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = React.useCallback((next: UiLang) => {
    setSessionLang(next);
    setApiLanguage(next);
    setUiLang(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Saqlab bo'lmasa — faqat shu sessiyada.
    }
    listeners.forEach((l) => l());
  }, []);

  const setDefaultLang = React.useCallback((next: UiLang) => setProfileLang(next), []);

  const value = React.useMemo<I18nValue>(() => {
    const dict = DICTS[lang];
    const loose = dict as Record<string, string | undefined>;
    const tx = (key: string, params?: Params, fallback?: string) => {
      const template = loose[key] ?? (uz as Record<string, string | undefined>)[key];
      return template !== undefined ? interpolate(template, params) : (fallback ?? key);
    };
    return {
      lang,
      setLang,
      setDefaultLang,
      hasStoredChoice,
      t: (key, params) => interpolate(dict[key], params),
      tx,
      // Tarjimasi yo'q (masalan tenant o'zi qo'shgan) kod: "new_lead" emas, "New lead"
      te: (group, v) => (v ? tx(`enum.${group}.${v}`, undefined, humanize(v)) : "—"),
      tf: (name) => tx(`field.${name}`, undefined, humanize(name)),
    };
  }, [lang, setLang, setDefaultLang, hasStoredChoice]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = React.useContext(I18nContext);
  if (!ctx) throw new Error("useI18n: I18nProvider yo'q");
  return ctx;
}
