/** Direktor ekranidagi kanallar halqasi uchun bo'laklar (faqat ko'rsatish). */
import type { SourceRow } from "@/api/types";
import { sumStrings } from "@/lib/decimal";

const SLICE_COLORS = [1, 2, 3, 4, 5].map((n) => `var(--color-viz-${n})`);

export interface Slice {
  key: string;
  name: string;
  leads: number;
  won: number;
  revenue: string;
  spend: string;
  roas: string | null;
  color: string;
}

/**
 * Eng katta 5 manba alohida, qolgani — "Boshqa"; manbasi noma'lum so'rovlar — kulrang, oxirida.
 * Rang manbaga bir marta beriladi: ko'rsatkich (so'rovlar ↔ sotuv) almashganda o'zgarmaydi.
 */
export function channelSlices(
  rows: readonly SourceRow[],
  labels: { unknown: string; other: string },
): Slice[] {
  const active = rows
    .filter((s) => s.leads > 0 || s.won > 0 || Number(s.revenue) > 0 || Number(s.spend) > 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue) || b.leads - a.leads);
  const toSlice = (s: SourceRow, color: string): Slice => ({
    key: s.source_id ?? "none",
    name: s.source_id ? s.name : labels.unknown,
    leads: s.leads,
    won: s.won,
    revenue: s.revenue,
    spend: s.spend,
    roas: s.roas ?? null,
    color,
  });
  const known = active.filter((s) => s.source_id);
  const rest = known.slice(SLICE_COLORS.length);
  return [
    ...known.slice(0, SLICE_COLORS.length).map((s, i) => toSlice(s, SLICE_COLORS[i]!)),
    ...(rest.length > 0
      ? [
          {
            key: "other",
            name: labels.other,
            leads: rest.reduce((n, s) => n + s.leads, 0),
            won: rest.reduce((n, s) => n + s.won, 0),
            revenue: sumStrings(rest.map((s) => s.revenue)),
            spend: sumStrings(rest.map((s) => s.spend)),
            roas: null,
            color: "var(--color-muted-foreground)",
          },
        ]
      : []),
    ...active.filter((s) => !s.source_id).map((s) => toSlice(s, "var(--color-viz-neutral)")),
  ];
}
