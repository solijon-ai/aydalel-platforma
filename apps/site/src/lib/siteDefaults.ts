/**
 * Saytning standart (taxminiy) qiymatlari — bitta joyda. Bular biznes fakti EMAS: kompaniya
 * paneldagi kontent/sozlama orqali almashtiradi, qiymatlarni mijoz tasdiqlashi kerak.
 */

/** Logotip API'da (`site.logo_url`) bo'lmasa — sayt bilan keladigan fayl (scripts/brand-icons.mjs). */
export const FALLBACK_LOGO = {
  src: "/brand/logo-header.webp",
  png: "/brand/logo-header.png",
  width: 129,
  height: 64,
  /** Kvadrat nusxa — Organization JSON-LD `logo` (Google kamida 112×112 talab qiladi). */
  square: "/brand/logo-512.png",
} as const;

/**
 * "Mening uyim" kalkulyatori: kesish va siniq uchun zaxira (%) — TAXMINIY standart qiymat.
 * Foydalanuvchi o'zgartira oladi; kompaniya `home.calculator.waste_percent` bilan almashtiradi.
 * Mijoz tasdiqlashi kerak.
 */
export const DEFAULT_WASTE_PERCENT = 5;

/** Zaxira foizi chegarasi (kiritish tekshiruvi uchun). */
export const MAX_WASTE_PERCENT = 50;

/**
 * Rang namunalari (swatch) uchun ekrandagi rang: mahsulot rang kodi yoki nomi → HEX.
 * Faqat ko'rinish uchun (haqiqiy tusni mahsulot surati beradi). Mahsulot atributida
 * `color_hex` bo'lsa — o'sha ishlatiladi. Kalitlar kichik harfda; mos kelmasa — neytral.
 */
export const SWATCH_COLORS: Readonly<Record<string, string>> = {
  red: "#a8402f",
  qizil: "#a8402f",
  красная: "#a8402f",
  красный: "#a8402f",
  wht: "#ece8e1",
  white: "#ece8e1",
  oq: "#ece8e1",
  белая: "#ece8e1",
  белый: "#ece8e1",
  blk: "#2a2b2d",
  black: "#2a2b2d",
  qora: "#2a2b2d",
  чёрная: "#2a2b2d",
  черная: "#2a2b2d",
  чёрный: "#2a2b2d",
  gry: "#8c8f93",
  grey: "#8c8f93",
  gray: "#8c8f93",
  kulrang: "#8c8f93",
  серая: "#8c8f93",
  серый: "#8c8f93",
  yel: "#d6a945",
  yellow: "#d6a945",
  sariq: "#d6a945",
  жёлтая: "#d6a945",
  желтая: "#d6a945",
  brn: "#7a5236",
  brown: "#7a5236",
  jigarrang: "#7a5236",
  grn: "#5d7a52",
  green: "#5d7a52",
  yashil: "#5d7a52",
  blu: "#51708d",
  blue: "#51708d",
  "ko'k": "#51708d",
  org: "#c9733a",
  orange: "#c9733a",
  "to'q sariq": "#c9733a",
};

export const NEUTRAL_SWATCH = "#b9b2a7";

/** "Mening uyim" kalkulyatorini ochadigan havola langari (`/uz#my-home`). */
export const MY_HOME_ANCHOR = "my-home";
