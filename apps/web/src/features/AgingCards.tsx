"use client";

import { Money } from "@/components/data/display";
import { StatCard } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";

export const AGING_BUCKETS = ["current", "0_30", "31_60", "60_plus"] as const;

export function AgingCards({
  aging,
  currency,
}: {
  aging: Record<string, string>;
  currency: string;
}) {
  const { te } = useI18n();
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
      {AGING_BUCKETS.map((b) => (
        <StatCard
          key={b}
          compact
          tone={b === "60_plus" ? "danger" : undefined}
          label={te("aging", b)}
          value={<Money value={aging[b] ?? "0"} currency={currency} />}
        />
      ))}
    </div>
  );
}
