"use client";

import * as React from "react";
import { setApiLanguage } from "@/api/client";
import { setUiLang } from "@/lib/uiContext";
import type { UiLang } from "@/lib/money";
import { detectUiLang } from "./detect";
import { cachedMessages, loadMessages } from "./load";
import { humanize, interpolate, type MessageKey, type Params } from "./messages";
import { uz } from "./uz";

export const LANGS: readonly UiLang[] = ["uz", "ru", "en", "zh"];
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

// Tanlangan til lug'ati sahifa skripti ishga tushishi bilan yuklana boshlaydi (hydration bilan parallel).
if (typeof window !== "undefined") {
  void loadMessages(readStored() ?? readBrowserLang()).catch(() => undefined);
}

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
  const requested: UiLang = sessionLang ?? stored ?? profileLang ?? browserLang;
  const hasStoredChoice = sessionLang !== null || stored !== null;
  // Lug'at hali yuklanmagan bo'lsa — oldingi tayyor til ko'rsatiladi (sahifa bo'sh qolmaydi).
  const [shown, setShown] = React.useState<UiLang>("uz");
  const lang: UiLang = cachedMessages(requested) ? requested : shown;

  React.useEffect(() => {
    let alive = true;
    loadMessages(requested)
      .then(() => {
        if (alive) setShown(requested);
      })
      .catch(() => undefined); // tarmoq xatosi — oldingi til qoladi, keyingi tanlovda qayta urinadi
    return () => {
      alive = false;
    };
  }, [requested]);

  // Birinchi so'rovlardan oldin ham to'g'ri til yuborilsin.
  setApiLanguage(requested);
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
    const dict = cachedMessages(lang) ?? uz;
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
