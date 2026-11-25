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
  { status: "ok"; result: CalcResult } | { status: "hidden" } | { status: "error" };

/** "12,5" → "12.5"; noto'g'ri yoki nol bo'lsa `null` (float'ga o'girilmaydi — satr ketadi). */
export function normalizeArea(value: string): string | null {
  const area = value.replace(",", ".").trim();
  return /^\d+(\.\d+)?$/.test(area) && Number(area) > 0 ? area : null;
}

export async function requestCalculation(input: CalcInput): Promise<CalcResponse> {
  const area = normalizeArea(input.area);
  if (!area) return { status: "error" };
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
