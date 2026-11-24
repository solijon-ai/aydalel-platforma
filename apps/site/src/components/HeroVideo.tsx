"use client";

import { useEffect, useRef } from "react";

/**
 * Fon videosi kechiktirib yuklanadi (LCP'ga ta'sir qilmasligi uchun): sahifa yuklangandan keyin,
 * harakatni kamaytirish yoki trafikni tejash yoqilmagan bo'lsa.
 */
export function HeroVideo({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || connection?.saveData) {
      return;
    }
    const start = () => {
      video.src = src;
      void video.play().catch(() => undefined);
    };
    if (document.readyState === "complete") {
      const id = window.setTimeout(start, 300);
      return () => window.clearTimeout(id);
    }
    window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, [src]);

  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="none"
      poster={poster}
      aria-hidden="true"
      className="absolute inset-0 size-full object-cover"
    />
  );
}
