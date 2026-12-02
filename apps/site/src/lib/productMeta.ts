import { format, type Dictionary } from "@/lib/i18n";

/** Mahsulot sahifasi meta matnlari uchun lug'at bo'limi. */
export type ProductSeoTexts = Dictionary["product"]["seo"];

/** Qidiruv natijasidagi tavsif chegarasi (belgi). */
export const META_DESCRIPTION_MAX = 160;
/** API tavsifi shu uzunlikkacha qisqartiriladi. */
export const API_DESCRIPTION_MAX = 155;
/** Sarlavha + layout qo'shadigan " — {brend}" birgalikda shundan oshmasin. */
export const META_TITLE_MAX = 65;
/** Shundan qisqa API tavsifi snippet uchun yaramaydi — shablon ishlatiladi. */
const MIN_API_DESCRIPTION = 50;

export interface ProductMetaInput {
  name: string;
  /** API'dagi tavsif (bo'sh bo'lishi mumkin). */
  description: string;
  /** Formatlangan eng past narx ("78 400 so'm"); narx yo'q bo'lsa `null`. */
  price: string | null;
  /** O'lchov birligi yorlig'i ("м²"); bo'lmasa bo'sh satr. */
  unit: string;
  /** Kategoriyaning tarjima qilingan nomi; faqat ko'rsatishga yaroqli bo'lsa. */
  category: string | null;
  availability: "in_stock" | "on_order" | null;
  /** Layout sarlavha shabloni qo'shadigan brend (`%s — {brand}`). */
  brand: string;
}

export interface ProductMeta {
  /** Brendsiz sarlavha (brendni layout shabloni qo'shadi). */
  title: string;
  description: string;
  /** API tavsifi bo'sh bo'lganda sahifada ko'rsatiladigan kirish matni. */
  intro: string;
}

function clean(text: string): string {
  // Oddiy bo'shliqlar birlashtiriladi; narxdagi bo'linmas bo'shliq (NBSP) saqlanadi
  return text.replace(/[^\S ]+/g, " ").trim();
}

/** Gaplarni bitta matnga: xitoycha to'liq to'xtashdan keyin bo'shliq qo'yilmaydi. */
function joinSentences(parts: string[]): string {
  return clean(parts.filter(Boolean).join(" ")).replace(/([。！？]) /g, "$1");
}

/** So'z chegarasida `max` belgigacha qisqartiradi (oxiriga "…"). */
export function truncate(text: string, max = META_DESCRIPTION_MAX): string {
  const value = clean(text);
  if (value.length <= max) return value;
  let cut = value.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // Bo'shliqsiz matnda (xitoycha) yoki juda uzun so'zda — belgidan kesiladi
  if (space > max * 0.6) cut = cut.slice(0, space);
  return `${cut.replace(/[\s,.;:!?—–-]+$/u, "")}…`;
}

function buildTitle(input: ProductMetaInput, t: ProductSeoTexts): string {
  const name = clean(input.name);
  const brandLength = input.brand ? input.brand.length + 3 : 0;
  const fits = (title: string) => title.length + brandLength <= META_TITLE_MAX;
  const candidates = [
    input.price ? format(t.titlePriced, { name, price: input.price }) : "",
    format(t.title, { name }),
  ].filter(Boolean);
  return candidates.find(fits) ?? name;
}

function buildDescription(input: ProductMetaInput, t: ProductSeoTexts): string {
  const own = clean(input.description);
  if (own.length >= MIN_API_DESCRIPTION) return truncate(own, API_DESCRIPTION_MAX);

  const name = clean(input.name);
  const lead = input.price
    ? format(t.lead, {
        name,
        price: input.unit
          ? format(t.priceUnit, { price: input.price, unit: input.unit })
          : format(t.price, { price: input.price }),
      })
    : format(t.leadNoPrice, { name });
  const stock =
    input.availability === "in_stock"
      ? t.inStock
      : input.availability === "on_order"
        ? t.onOrder
        : "";
  // Sig'masa avval chaqiriq, keyin qoldiq gapi tushib qoladi; oxirgi chora — qisqartirish
  const variants = [
    [lead, stock, t.claim, t.cta],
    [lead, stock, t.claim],
    [lead, t.claim],
  ].map(joinSentences);
  const fitting = variants.find((v) => v.length <= META_DESCRIPTION_MAX);
  return fitting ?? truncate(variants[variants.length - 1] ?? lead);
}

function buildIntro(input: ProductMetaInput, t: ProductSeoTexts): string {
  const name = clean(input.name);
  const category = input.category ? clean(input.category) : "";
  return joinSentences([
    category ? format(t.introCategory, { name, category }) : format(t.introPlain, { name }),
    input.price && input.unit ? format(t.introUnit, { unit: input.unit }) : "",
    t.introCost,
  ]);
}

/** Mahsulot sahifasining `<title>`, meta tavsifi va kirish matni (faqat mavjud faktlardan). */
export function buildProductMeta(input: ProductMetaInput, t: ProductSeoTexts): ProductMeta {
  return {
    title: buildTitle(input, t),
    description: buildDescription(input, t),
    intro: buildIntro(input, t),
  };
}
