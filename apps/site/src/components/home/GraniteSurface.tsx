"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { graniteDataUrl, whenIdle } from "@/lib/graniteTexture";
import { paletteFrom } from "@/lib/stone";

/**
 * Tosh yuzasi: serverda va gidratsiyagacha CSS gradient (`stone-fallback`), ko'ringanda brauzer
 * bo'sh paytida protsedurali granit teksturasi (seed bo'yicha) bilan almashtiriladi.
 */
export function GraniteSurface({
  color,
  speckle,
  seed,
  size = 256,
  grain = 3.2,
  tile = 128,
  className = "",
  style,
}: {
  color: string;
  speckle: string;
  seed: number;
  /** Tekstura o'lchami (px). */
  size?: number;
  grain?: number;
  /** Ekrandagi takrorlanish o'lchami (CSS px). */
  tile?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let cancelIdle: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        cancelIdle = whenIdle(() =>
          setUrl(graniteDataUrl({ seed, size, grain, palette: paletteFrom(color, speckle) })),
        );
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelIdle?.();
    };
  }, [color, speckle, seed, size, grain]);

  return (
    <span
      ref={ref}
      aria-hidden
      className={`stone-fallback ${className}`}
      style={
        {
          "--stone": color,
          "--speck": speckle,
          ...(url ? { backgroundImage: `url(${url})`, backgroundSize: `${tile}px ${tile}px` } : {}),
          ...style,
        } as CSSProperties
      }
    />
  );
}
