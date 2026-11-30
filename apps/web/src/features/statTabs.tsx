"use client";

import type { LucideIcon } from "lucide-react";
import * as React from "react";
import { useResourceList } from "@/api/hooks";
import type { ListParams, ResourceKey } from "@/api/types";
import { cn } from "@/lib/utils";

/** Ro'yxatdagi yozuvlar soni (bitta yozuv + `with_total`). Hisoblanmagan bo'lsa — null. */
export function useCount(resource: ResourceKey, params: ListParams, enabled = true) {
  return useResourceList(resource, params, { limit: 1, withTotal: true, enabled }).total;
}

export interface StatTab<T extends string> {
  value: T;
  label: React.ReactNode;
  hint?: React.ReactNode;
  icon: LucideIcon;
  /** CSS rang o'zgaruvchisi, masalan `--color-tone-rose` */
  tone: string;
  count: number | null | undefined;
}

/**
 * Raqamli tablar: har biri kartochka (belgi, son, izoh). Tanlangani rangli chegara bilan.
 * Oddiy tablar o'rniga — direktor bir qarashda "nechta" ekanini ko'radi.
 */
export function StatTabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  items: StatTab<T>[];
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn("mb-4 grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3", className)}
    >
      {items.map((item, i) => {
        const active = item.value === value;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            style={{
              animationDelay: `${i * 70}ms`,
              ...(active
                ? {
                    borderColor: `var(${item.tone})`,
                    boxShadow: `0 12px 28px -16px var(${item.tone}), 0 0 0 1px var(${item.tone})`,
                  }
                : {}),
            }}
            className={cn(
              "group relative flex animate-fade-up items-center gap-3 overflow-hidden rounded-2xl border bg-card p-4 text-left shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg",
            )}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full opacity-60 blur-2xl transition-opacity group-hover:opacity-100"
              style={{ background: `color-mix(in oklch, var(${item.tone}) 22%, transparent)` }}
            />
            <span
              aria-hidden
              className="relative grid size-11 shrink-0 place-items-center rounded-xl text-white transition-transform group-hover:scale-105"
              style={{
                background: `linear-gradient(140deg, color-mix(in oklch, var(${item.tone}) 88%, white), color-mix(in oklch, var(${item.tone}) 78%, black))`,
                boxShadow: `0 8px 18px -10px var(${item.tone})`,
              }}
            >
              <Icon className="size-5" />
            </span>
            <span className="relative min-w-0">
              <span className="block font-display text-2xl font-bold tabular-nums leading-tight">
                {item.count ?? "—"}
              </span>
              <span className="block text-sm font-medium leading-snug">{item.label}</span>
              {item.hint ? (
                <span className="block text-xs leading-snug text-muted-foreground">
                  {item.hint}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
