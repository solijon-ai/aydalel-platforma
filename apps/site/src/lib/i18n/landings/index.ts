import type { Locale } from "../locales";
import en from "./en";
import ru from "./ru";
import type { LandingDictionary } from "./types";
import tr from "./tr";
import uz from "./uz";
import zh from "./zh";

export type { LandingContent, LandingDictionary, LandingSection } from "./types";

const LANDINGS: Record<Locale, LandingDictionary> = { uz, ru, en, tr, zh };

export function getLandings(lang: Locale): LandingDictionary {
  return LANDINGS[lang];
}
