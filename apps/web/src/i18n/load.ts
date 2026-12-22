import type { UiLang } from "@/lib/money";
import type { Messages } from "./messages";
import { uz } from "./uz";

/**
 * Lug'atlar: o'zbekcha (asosiy, kalitlar manbai) har doim tayyor, qolganlari faqat kerak bo'lganda
 * alohida bo'lak sifatida yuklanadi. Aks holda har bir sahifa 4 tilning hammasini (~500 KB JS)
 * yuklab, tahlil qilardi — foydalanuvchiga esa bittasi kerak.
 */
type LazyLang = Exclude<UiLang, "uz">;

const LOADERS: Record<LazyLang, () => Promise<Messages>> = {
  ru: () => import("./ru").then((m) => m.ru),
  en: () => import("./en").then((m) => m.en),
  zh: () => import("./zh").then((m) => m.zh),
};

const cache = new Map<UiLang, Messages>([["uz", uz]]);
const pending = new Map<UiLang, Promise<Messages>>();

/** Yuklangan lug'at (yo'q bo'lsa — hali yuklanmagan). */
export function cachedMessages(lang: UiLang): Messages | undefined {
  return cache.get(lang);
}

/** Lug'atni yuklash; bir vaqtdagi takroriy chaqiruvlar bitta so'rovga birlashadi. */
export function loadMessages(lang: UiLang): Promise<Messages> {
  const ready = cache.get(lang);
  if (ready) return Promise.resolve(ready);
  let request = pending.get(lang);
  if (!request) {
    request = LOADERS[lang as LazyLang]()
      .then((dict) => {
        cache.set(lang, dict);
        return dict;
      })
      .finally(() => pending.delete(lang));
    pending.set(lang, request);
  }
  return request;
}
