"use client";

import { Money } from "@/components/data/display";
import { Card, CardContent } from "@/components/ui/misc";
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
        <Card key={b} className={b === "60_plus" ? "border-destructive/40" : undefined}>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">{te("aging", b)}</p>
            <p className="mt-1 whitespace-nowrap text-base font-semibold tabular-nums">
              <Money value={aging[b] ?? "0"} currency={currency} />
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
