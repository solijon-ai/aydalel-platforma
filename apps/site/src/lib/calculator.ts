/**
 * Kalkulyator so'rovi (`POST /public/{slug}/calculate`) — kalkulyator bo'limi va pastki
 * konfigurator paneli shu bitta funksiyadan foydalanadi (hisob mantig'i API'da).
 */

import { publicApiUrl, publicTenantSlug } from "./config";

export interface CalcResult {
  area_m2: string;
  thickness_cm: string;
  kg_per_m2: string;
  weight_kg: string;
  pallets: number;
  vehicle: string | null;
  vehicles_needed: number;
  containers: number;
  price?: Record<string, string>;
}

export interface CalcInput {
  area: string;
  thickness: string;
  sku?: string;
  export?: boolean;
}

export type CalcResponse =
  | { status: "ok"; result: CalcResult }
  | { status: "hidden" }
  /** Maydon son emas, nol yoki chegaradan katta — so'rov yuborilmaydi. */
  | { status: "invalid_area" }
  | { status: "error" };

/** API chegarasi (`StoneCalcIn.area_m2 <= 1 000 000`). */
export const MAX_AREA_M2 = 1_000_000;

/**
 * "12,5" → "12.5", "1 200" → "1200"; son emas, nol yoki chegaradan katta bo'lsa `null`
 * (float'ga o'girilmaydi — API'ga satr ketadi).
 */
export function normalizeArea(value: string): string | null {
  const area = value.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,7}(\.\d+)?$/.test(area)) return null;
  const number = Number(area);
  return number > 0 && number <= MAX_AREA_M2 ? area : null;
}

/** Mashina kodi (`kamaz`) → lug'atdagi nom; lug'atda yo'q kod (tenant sozlamasi) o'zicha qoladi. */
export function vehicleLabel(
  code: string | null | undefined,
  names: Readonly<Record<string, string>>,
): string | null {
  const key = code?.trim();
  if (!key) return null;
  const known = key.toLowerCase();
  return Object.hasOwn(names, known) ? (names[known] ?? key) : key;
}

/** Narx hisoblanmagan holatning sababi: mahsulot tanlanmagan yoki mahsulotda narx yo'q. */
export function missingPriceReason(
  sku: string | null | undefined,
): "choose_product" | "on_request" {
  return sku && sku.trim() ? "on_request" : "choose_product";
}

export async function requestCalculation(input: CalcInput): Promise<CalcResponse> {
  const area = normalizeArea(input.area);
  if (!area) return { status: "invalid_area" };
  try {
    const response = await fetch(
      `${publicApiUrl}/api/v1/public/${encodeURIComponent(publicTenantSlug)}/calculate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        // Summalar satr ko'rinishida (API Decimal'ga o'giradi)
        body: JSON.stringify({
          area_m2: area,
          thickness_cm: input.thickness,
          export: Boolean(input.export),
          ...(input.sku ? { sku: input.sku } : {}),
        }),
      },
    );
    if (response.status === 404) return { status: "hidden" };
    if (!response.ok) return { status: "error" };
    return { status: "ok", result: (await response.json()) as CalcResult };
  } catch {
    return { status: "error" };
  }
}
