/**
 * "Mening uyim" kalkulyatori — hovli/yo'lak uchun bruschatka va bordyur hisobi. Faqat aniq
 * formulalar (hech qanday "o'ylab topilgan" son yo'q):
 *   buyurtma maydoni = maydon × (1 + zaxira%)            → 0,01 m² gacha yuqoriga yaxlitlanadi
 *   1 m² dagi dona   = 1 / (eni × bo'yi)                  → mahsulot o'lchamidan (geometriya)
 *   plitka soni      = ⌈buyurtma maydoni / bitta plitka yuzasi⌉
 *   bordyur soni     = ⌈perimetr / bitta bordyur uzunligi⌉, metr = soni × uzunligi
 *   narx             = miqdor × katalog narxi (m² / m / dona — mahsulot birligiga qarab)
 * Og'irlik va mashinalar API'da (`/calculate`, kompaniya sozlamasidagi zichlik va mashinalar):
 * bordyur hajmi plitka qalinligidagi "teng maydon"ga aylantirib qo'shiladi.
 * Hisob BigInt o'nlik sonlarda (`lib/decimal.ts`), pul float'ga o'girilmaydi.
 */

import {
  add,
  ceilInt,
  cmp,
  dec,
  div,
  isPositive,
  mul,
  rescale,
  str,
  toNumber,
  type Dec,
} from "./decimal";
import { MAX_WASTE_PERCENT } from "./siteDefaults";
import { curbGeometry, paverGeometry, type Dimensions } from "./variants";

export interface PricedItem {
  unit: string | null;
  dims: Dimensions | null;
  price: { currency: string; amount: string } | null;
}

export interface YardInput {
  mode: "area" | "sides";
  area?: string;
  length?: string;
  width?: string;
  /** Qo'lda kiritilgan perimetr (m); bo'sh bo'lsa — tomonlardan 2 × (uzunlik + eni). */
  perimeter?: string;
  waste: string;
  paver: PricedItem;
  curb?: PricedItem | null;
}

export type YardError =
  "area" | "length" | "width" | "perimeter" | "waste" | "paver_size" | "curb_size";

export interface Money {
  currency: string;
  amount: string;
}

export interface YardResult {
  netArea: string;
  wastePercent: string;
  orderArea: string;
  piecesPerM2: string;
  paverPieces: string;
  paverThicknessCm: string | null;
  perimeter: string | null;
  perimeterAuto: boolean;
  curbPieces: string | null;
  curbMetres: string | null;
  curbPieceM: string | null;
  paverCost: Money | null;
  curbCost: Money | null;
  /** Barcha tanlangan mahsulotlar narxlangan va valyutasi bir xil bo'lsa. */
  total: Money | null;
  /** API og'irlik hisobi uchun: plitka qalinligidagi teng maydon (m²) va qalinlik (sm). */
  weightArea: string | null;
  weightIncludesCurb: boolean;
  /** Chizma uchun tomonlar (m, faqat ko'rinish). */
  plot: { w: number; h: number };
}

export const MAX_AREA = dec("1000000") as Dec;
const MAX_SIDE = dec("10000") as Dec;
const MAX_PERIMETER = dec("100000") as Dec;
const HUNDRED = dec("100") as Dec;
const THOUSAND = dec("1000") as Dec;
const MILLION = dec("1000000") as Dec;

function positiveWithin(value: string | undefined, max: Dec): Dec | null {
  const parsed = dec(value ?? "");
  return isPositive(parsed) && cmp(parsed, max) <= 0 ? parsed : null;
}

function cost(quantity: Dec, price: Money | null): Money | null {
  const amount = price ? dec(price.amount) : null;
  if (!price || !amount) return null;
  return { currency: price.currency, amount: str(rescale(mul(quantity, amount), 2), 2) };
}

export function calculateYard(
  input: YardInput,
): { ok: true; result: YardResult } | { ok: false; error: YardError } {
  let net: Dec;
  let auto: Dec | null = null;
  let plot = { w: 1, h: 1 };
  if (input.mode === "sides") {
    const length = positiveWithin(input.length, MAX_SIDE);
    if (!length) return { ok: false, error: "length" };
    const width = positiveWithin(input.width, MAX_SIDE);
    if (!width) return { ok: false, error: "width" };
    net = mul(length, width);
    if (cmp(net, MAX_AREA) > 0) return { ok: false, error: "area" };
    auto = mul(dec("2") as Dec, add(length, width));
    plot = { w: toNumber(length), h: toNumber(width) };
  } else {
    const area = positiveWithin(input.area, MAX_AREA);
    if (!area) return { ok: false, error: "area" };
    net = area;
    const side = Math.sqrt(toNumber(area));
    plot = { w: side, h: side };
  }

  const waste = dec(input.waste.trim() === "" ? "0" : input.waste);
  if (!waste || waste.value < 0n || cmp(waste, dec(MAX_WASTE_PERCENT) as Dec) > 0) {
    return { ok: false, error: "waste" };
  }

  let perimeter: Dec | null = auto;
  const manual = (input.perimeter ?? "").trim();
  if (manual) {
    const parsed = dec(manual);
    if (!parsed || parsed.value < 0n || cmp(parsed, MAX_PERIMETER) > 0)
      return { ok: false, error: "perimeter" };
    perimeter = parsed;
  }

  const paver = paverGeometry(input.paver.dims);
  if (!paver) return { ok: false, error: "paver_size" };
  const face = dec(String(paver.faceMm2)) as Dec;

  // Buyurtma maydoni: 0,01 m² gacha yuqoriga
  const order = div(mul(net, add(HUNDRED, waste)), HUNDRED, 2, "up") as Dec;
  const pieces = ceilInt(div(mul(order, MILLION), face, 0, "up") as Dec);
  const perM2 = div(MILLION, face, 2) as Dec;

  let curbPieces: bigint | null = null;
  let curbMetres: Dec | null = null;
  let curbPieceM: Dec | null = null;
  let curbSection: Dec | null = null;
  let curbLength: Dec | null = null;
  if (input.curb) {
    const curb = curbGeometry(input.curb.dims);
    if (!curb) return { ok: false, error: "curb_size" };
    curbLength = dec(String(curb.lengthMm)) as Dec;
    curbSection = curb.sectionMm2 ? (dec(String(curb.sectionMm2)) as Dec) : null;
    curbPieceM = div(curbLength, THOUSAND, 3) as Dec;
    if (perimeter && perimeter.value > 0n) {
      curbPieces = ceilInt(div(mul(perimeter, THOUSAND), curbLength, 0, "up") as Dec);
      curbMetres = div(mul({ value: curbPieces, scale: 0 }, curbLength), THOUSAND, 3) as Dec;
    } else {
      curbPieces = 0n;
      curbMetres = { value: 0n, scale: 0 };
    }
  }

  // Narx: birlikka qarab (m² — maydon, dona — soni, m — metr)
  const paverQty =
    input.paver.unit === "m2"
      ? order
      : input.paver.unit === "pcs"
        ? { value: pieces, scale: 0 }
        : null;
  const paverCost = paverQty ? cost(paverQty, input.paver.price) : null;
  let curbCost: Money | null = null;
  if (input.curb && curbPieces !== null && curbMetres) {
    const qty =
      input.curb.unit === "m"
        ? curbMetres
        : input.curb.unit === "pcs"
          ? { value: curbPieces, scale: 0 }
          : null;
    curbCost = qty ? cost(qty, input.curb.price) : null;
  }
  let total: Money | null = null;
  if (paverCost && (!input.curb || (curbCost && curbCost.currency === paverCost.currency))) {
    const sum = curbCost
      ? add(dec(paverCost.amount) as Dec, dec(curbCost.amount) as Dec)
      : (dec(paverCost.amount) as Dec);
    total = { currency: paverCost.currency, amount: str(rescale(sum, 2), 2) };
  }

  // Og'irlik uchun teng maydon: bordyur hajmi / plitka qalinligi
  let weightArea: string | null = null;
  let weightIncludesCurb = false;
  if (paver.thicknessMm) {
    const thickness = dec(String(paver.thicknessMm)) as Dec;
    let equivalent = order;
    if (curbPieces && curbPieces > 0n && curbSection && curbLength) {
      const volumeMm3 = mul(mul({ value: curbPieces, scale: 0 }, curbLength), curbSection);
      equivalent = add(order, div(volumeMm3, mul(thickness, MILLION), 3) as Dec);
      weightIncludesCurb = true;
    }
    weightArea = str(rescale(equivalent, 3, "up"));
  }

  return {
    ok: true,
    result: {
      netArea: str(rescale(net, 2, "half")),
      wastePercent: str(waste),
      orderArea: str(order),
      piecesPerM2: str(perM2),
      paverPieces: pieces.toString(),
      paverThicknessCm: paver.thicknessMm
        ? str(div(dec(String(paver.thicknessMm)) as Dec, dec("10") as Dec, 2) as Dec)
        : null,
      perimeter: perimeter ? str(rescale(perimeter, 2)) : null,
      perimeterAuto: !manual && Boolean(auto),
      curbPieces: curbPieces !== null ? curbPieces.toString() : null,
      curbMetres: curbMetres ? str(curbMetres) : null,
      curbPieceM: curbPieceM ? str(curbPieceM) : null,
      paverCost,
      curbCost,
      total,
      weightArea,
      weightIncludesCurb,
      plot,
    },
  };
}
