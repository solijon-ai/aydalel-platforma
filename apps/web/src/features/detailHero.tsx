"use client";

import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Karta sahifalarining (bitim, mijoz, kompaniya) tepadagi to'q bloki:
 * suzuvchi nurlar, ichida sarlavha, tugmalar va kichik ko'rsatkichlar.
 */
export function DetailHero({
  children,
  glow = "--color-tone-teal",
  className,
}: {
  children: React.ReactNode;
  /** Ikkinchi nurning rangi (CSS o'zgaruvchi) */
  glow?: string;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--color-ink-2)] via-[var(--color-ink)] to-[var(--color-ink-deep)] p-6 text-white shadow-xl sm:p-8",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -left-20 -top-24 size-80 animate-drift rounded-full bg-[var(--color-brand)]/40 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 right-0 size-80 animate-drift-slow rounded-full blur-3xl"
        style={{ background: `color-mix(in oklch, var(${glow}) 28%, transparent)` }}
      />
      <div className="relative flex flex-col gap-6">{children}</div>
    </section>
  );
}

/** To'q blok ichidagi kichik ko'rsatkich (shisha karta). */
export function HeroStat({
  icon: Icon,
  label,
  children,
  progress,
  accent,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
  /** 0..1 — ostidagi chiziq */
  progress?: number;
  accent: string;
  hint?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl bg-white/[0.08] p-4 ring-1 ring-white/10 backdrop-blur">
      <span className="flex items-center gap-2 text-xs text-white/70">
        <Icon className="size-4" style={{ color: accent }} aria-hidden />
        {label}
      </span>
      <span className="truncate font-display text-xl font-bold tabular-nums">{children}</span>
      {hint ? <span className="text-xs text-white/60">{hint}</span> : null}
      {progress !== undefined ? (
        <span className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <span
            className="block h-full animate-grow-x rounded-full"
            style={{
              width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`,
              background: accent,
            }}
          />
        </span>
      ) : null}
    </div>
  );
}

/** Oq-shaffof tugma uslubi (to'q blok ustida). */
export const HERO_GHOST_BUTTON =
  "border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white";
export const HERO_SOLID_BUTTON = "border-0 bg-white text-[var(--color-ink-deep)] hover:bg-white/90";
