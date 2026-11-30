"use client";

/**
 * Direktor ekranining vizual "g'ishtlari": son sanab chiqishi, halqa ko'rsatkich, avatar,
 * kanal belgisi, shishasimon karta. Faqat ko'rsatish uchun — hisob-kitob emas.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

/** 0 dan `target` gacha silliq sanab chiqadi (ease-out). Harakat o'chirilgan bo'lsa — darhol. */
export function useCountUp(target: number, duration = 1400): number {
  const [value, setValue] = React.useState(0);
  React.useEffect(() => {
    if (!Number.isFinite(target)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(target * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

/**
 * Pul summasi noldan sanab chiqadi, oxirida aniq qiymat (decimal satr) ko'rsatiladi —
 * animatsiya yaxlitlash xatosini ko'rsatib qo'ymaydi.
 */
export function CountMoney({
  value,
  currency,
  format,
}: {
  value: string | null | undefined;
  currency: string;
  format: (value: string, currency: string) => string;
}) {
  const target = Number(value ?? 0);
  const shown = useCountUp(target, 1200);
  const done = Math.abs(shown - target) < 0.005;
  return <>{done ? format(value ?? "0", currency) : format(shown.toFixed(2), currency)}</>;
}

/** Halqa: 0..1 ulush, markazda qiymat va ostida nom. Chiziq ochilib boradi. */
export function Ring({
  value,
  label,
  display,
  color,
  size = 92,
  stroke = 8,
  track,
  labelClassName,
}: {
  value: number;
  label: string;
  display: string;
  color: string;
  size?: number;
  stroke?: number;
  track?: string;
  labelClassName?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <figure className="flex flex-col items-center gap-2">
      {/* Telefonda kichikroq (uchta halqa bir qatorga sig'sin), kattaroq ekranda — `size` */}
      <div
        className="relative size-[76px] sm:size-[var(--ring)]"
        style={{ "--ring": `${size}px` } as React.CSSProperties}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" aria-hidden>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={track ?? `color-mix(in oklch, ${color} 22%, transparent)`}
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - shown)}
            style={{
              transition: "stroke-dashoffset 1.4s cubic-bezier(0.2,0.7,0.2,1)",
              filter: `drop-shadow(0 0 6px ${color})`,
            }}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-base font-semibold tabular-nums sm:text-lg">
          {display}
        </span>
      </div>
      <figcaption className={cn("text-center text-xs", labelClassName)}>{label}</figcaption>
    </figure>
  );
}

export { Avatar } from "@/components/ui/avatar";

/** Kanal rangi — hamma kanal uchun bitta (rang-baranglik ko'zni charchatadi; farq — nomda). */
const TONES = [
  "var(--color-primary)",
  "var(--color-tone-teal)",
  "var(--color-tone-amber)",
  "var(--color-tone-violet)",
  "var(--color-tone-sky)",
  "var(--color-tone-rose)",
];

/** Kanal rangi — ro'yxatdagi o'rni bo'yicha yumshoq urg'u (bir xil yorug'likda, olachalpoq emas). */
export function channelColor(index = 0): string {
  return TONES[index % TONES.length]!;
}

export function ChannelMark({ label, index = 0 }: { label: string; index?: number }) {
  const color = channelColor(index);
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-xl text-sm font-bold text-white shadow-sm"
      style={{
        background: `linear-gradient(135deg, ${color}, color-mix(in oklch, ${color} 70%, black))`,
      }}
    >
      {label.charAt(0).toUpperCase()}
    </span>
  );
}

/** Bento plitkasi: bir xil radius va soya, ichida sarlavha qatori. */
export function Tile({
  className,
  children,
  id,
  delay,
}: {
  className?: string;
  children: React.ReactNode;
  id?: string;
  /** Ketma-ket paydo bo'lish uchun kechikish (ms) */
  delay?: number;
}) {
  return (
    <section
      id={id}
      style={delay !== undefined ? { animationDelay: `${delay}ms` } : undefined}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-xl",
        delay !== undefined && "animate-fade-up",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function TileHeader({
  title,
  hint,
  action,
  help,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  help?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight">
          {title}
          {help}
        </h2>
        {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}
