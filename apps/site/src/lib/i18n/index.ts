import en from "./dictionaries/en";
import ru from "./dictionaries/ru";
import tr from "./dictionaries/tr";
import uz, { type Dictionary } from "./dictionaries/uz";
import zh from "./dictionaries/zh";
import type { Locale } from "./locales";

export type { Dictionary };

const DICTIONARIES: Record<Locale, Dictionary> = { uz, ru, en, tr, zh };

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** `"{price} dan boshlab"` + `{ price: "$30" }` → `"$30 dan boshlab"`. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
