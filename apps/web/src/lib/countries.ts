/**
 * Davlatlar (ISO 3166-1 alpha-2) — tanlash ro'yxati uchun. Nomlar kodga yozilmaydi: brauzerning
 * `Intl.DisplayNames` i UI tilida beradi (o'zbekcha, ruscha, inglizcha, xitoycha).
 */
import type { UiLang } from "./money";

export const COUNTRY_CODES: readonly string[] = [
  "AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD",
  "CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA",
  "GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH",
  "KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR",
  "MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS",
  "RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT",
  "TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW",
]
  .join(" ")
  .split(" ");

const cache = new Map<string, Intl.DisplayNames | null>();

function displayNames(lang: UiLang): Intl.DisplayNames | null {
  if (!cache.has(lang)) {
    try {
      cache.set(lang, new Intl.DisplayNames([lang, "en"], { type: "region" }));
    } catch {
      cache.set(lang, null);
    }
  }
  return cache.get(lang) ?? null;
}

/** Davlat nomi UI tilida; brauzer bilmasa — kodning o'zi. */
export function countryName(code: string, lang: UiLang): string {
  const upper = code.toUpperCase();
  try {
    return displayNames(lang)?.of(upper) ?? upper;
  } catch {
    return upper;
  }
}

/** Tanlash ro'yxati: nom bo'yicha alifbo tartibida (joriy tilda). */
export function countryOptions(lang: UiLang): { code: string; name: string }[] {
  const collator = new Intl.Collator(lang);
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, lang) })).sort((a, b) =>
    collator.compare(a.name, b.name),
  );
}
