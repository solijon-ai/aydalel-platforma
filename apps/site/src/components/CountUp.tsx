"use client";

import { useEffect, useRef, useState } from "react";

import { formatNumber } from "@/lib/content";
import { prefersReducedMotion } from "@/lib/motion";

const NUMERIC_RE = /^(\D*?)(\d[\d\s .,]*\d|\d)(\D*)$/u;

/**
 * Son ekranga kirganda 0 dan sanab chiqadi va aniq yakuniy matnda to'xtaydi (oxirida — asl
 * satr, formatlash o'zgarmaydi). Joyi yakuniy matn bilan oldindan band — CLS yo'q. Server va
 * JS'siz holatda — darhol yakuniy qiymat; "harakatni kamaytirish"da animatsiya yo'q.
 * Son bo'lmagan matn ("24/7") o'zgarishsiz chiqadi.
 */
export function CountUp({
  value,
  locale,
  duration = 1400,
  className = "",
}: {
  value: string;
  locale: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    const match = NUMERIC_RE.exec(value.trim());
    if (!el || !match || prefersReducedMotion()) return;
    const [, prefix = "", digits = "", suffix = ""] = match;
    // "1 200,5" / "1,200.5" → kasr xonasi oxirgi ajratkichdan keyingi 1–2 raqam bo'lsa
    const compact = digits.replace(/[\s ]/g, "");
    const frac = /[.,](\d{1,2})$/.exec(compact);
    const decimals = frac?.[1]?.length ?? 0;
    const target = Number(
      decimals
        ? `${compact.slice(0, -decimals - 1).replace(/[.,]/g, "")}.${frac?.[1]}`
        : compact.replace(/[.,]/g, ""),
    );
    if (!Number.isFinite(target) || target <= 0) return;
    let raf = 0;
    let started = false;
    const run = () => {
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - (1 - t) ** 3;
        if (t >= 1) {
          setShown(null);
          return;
        }
        setShown(
          `${prefix}${formatNumber((target * eased).toFixed(decimals), locale, decimals)}${suffix}`,
        );
        raf = requestAnimationFrame(step);
      };
      setShown(`${prefix}${formatNumber(0, locale, 0)}${suffix}`);
      raf = requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || started) return;
        started = true;
        observer.disconnect();
        run();
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, locale, duration]);

  return (
    <span ref={ref} className={`relative inline-block tabular-nums ${className}`}>
      <span className={shown === null ? undefined : "opacity-0"}>{value}</span>
      {shown !== null ? (
        <span aria-hidden className="absolute inset-y-0 left-0 whitespace-nowrap">
          {shown}
        </span>
      ) : null}
    </span>
  );
}
