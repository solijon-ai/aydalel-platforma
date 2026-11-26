/**
 * Davlatlar ro'yxati (ISO 3166-1 alpha-2) — eksport formasidagi tanlov uchun. Nomlar brauzer/Node
 * `Intl.DisplayNames` dan sahifa tilida olinadi (lug'atga 249 ta nom yozilmaydi), tartib — shu
 * tildagi alifbo bo'yicha. Sof funksiyalar (testlanadi).
 */

export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI " +
  "BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN " +
  "CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK " +
  "FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM " +
  "HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN " +
  "KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK " +
  "ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP " +
  "NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF " +
  "TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI " +
  "VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const CODE_SET: ReadonlySet<string> = new Set(COUNTRY_CODES);

export function isCountryCode(value: unknown): value is string {
  return typeof value === "string" && CODE_SET.has(value);
}

export interface CountryOption {
  /** ISO 3166-1 alpha-2, katta harf. */
  code: string;
  name: string;
}

/**
 * Tanlov ro'yxati: `{ code, name }`, nom `intlLocale` tilida, shu til alifbosi bo'yicha
 * tartiblangan. Muhit nomni bilmasa (eski brauzer) — kodning o'zi ko'rsatiladi.
 */
export function countryOptions(intlLocale: string): CountryOption[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([intlLocale], { type: "region", fallback: "code" });
  } catch {
    names = null;
  }
  const options = COUNTRY_CODES.map((code) => {
    let name: string | undefined;
    try {
      name = names?.of(code);
    } catch {
      name = undefined;
    }
    return { code, name: name || code };
  });
  let compare: (a: string, b: string) => number;
  try {
    compare = new Intl.Collator(intlLocale).compare;
  } catch {
    compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  }
  return options.sort((a, b) => compare(a.name, b.name) || (a.code < b.code ? -1 : 1));
}
