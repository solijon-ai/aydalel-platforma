"use client";

import { Money } from "@/components/data/display";
import { useI18n } from "@/i18n/I18nProvider";
import { isZero, parseDec } from "@/lib/decimal";
import { cn } from "@/lib/utils";

export const AGING_BUCKETS = ["current", "0_30", "31_60", "60_plus"] as const;

/** Muddat guruhi ranglari: hali muddati kelmagan — brend, keyin sariqdan qizilgacha. */
export const AGING_COLORS: Record<(typeof AGING_BUCKETS)[number], string> = {
  current: "var(--color-brand)",
  "0_30": "oklch(0.8 0.16 75)",
  "31_60": "oklch(0.7 0.19 45)",
  "60_plus": "oklch(0.6 0.22 25)",
};

function isZeroAmount(value: string | undefined): boolean {
  const d = parseDec(value ?? "0");
  return d === null || isZero(d);
}

export function AgingCards({
  aging,
  currency,
}: {
  aging: Record<string, string>;
  currency: string;
}) {
  const { te } = useI18n();
  // Chiziq uzunligi uchun ulush (faqat ko'rsatish; summa o'zi aniq satr ko'rinishida)
  const total = AGING_BUCKETS.reduce((s, b) => s + Number(aging[b] ?? 0), 0);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
      {AGING_BUCKETS.map((b, i) => {
        const color = AGING_COLORS[b];
        const share = total > 0 ? Number(aging[b] ?? 0) / total : 0;
        const alarm = b === "60_plus" && !isZeroAmount(aging[b]);
        return (
          <div
            key={b}
            className={cn(
              "flex animate-fade-up flex-col gap-2 rounded-2xl border p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg",
              alarm && "ring-2 ring-destructive/40",
            )}
            style={{
              animationDelay: `${i * 60}ms`,
              background: `color-mix(in oklch, ${color} 9%, var(--color-card))`,
              borderColor: `color-mix(in oklch, ${color} 30%, transparent)`,
            }}
          >
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />
              {te("aging", b)}
            </span>
            <Money
              value={aging[b] ?? "0"}
              currency={currency}
              className="whitespace-nowrap font-display text-xl font-bold tabular-nums"
            />
            <span className="h-1.5 overflow-hidden rounded-full bg-card">
              <span
                className="block h-full animate-grow-x rounded-full"
                style={{ width: `${Math.round(share * 100)}%`, background: color }}
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}
