"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { coverRect, filmFrameSrc, frameAt, loadOrder, nearestLoaded } from "@/lib/film";

/**
 * Scroll bilan boshqariladigan film: AI video (bitta uzluksiz kadr) WebP kadrlarga ajratilgan,
 * scroll kadrni tanlaydi — oldinga ham, orqaga ham, xohlagan tezlikda. Bir nechta klip ketma-ket
 * ulanadi (har klip oldingisining oxirgi kadridan boshlangan — chok sezilmaydi).
 *
 * Kadrlar yuklanishi: avval har 8-kadr ("eskiz", film darhol scroll'ga javob beradi), keyin
 * zichlashadi. Qo'shni ikki kadr aralashtirib chiziladi — 12 kadr/s manba ham silliq ko'rinadi.
 * Yopishqoq kanvas — orqa qatlam; `children` (sarlavha, bosqich matnlari) uning ustidan oqadi.
 */

export interface FilmClip {
  name: string;
  frames: number;
}

export interface ScrollFilmProps {
  clips: FilmClip[];
  /** Kadr kengliklari (px): telefon uchun kichigi, kompyuter uchun kattasi. */
  widths: [number, number];
  /** Birinchi kadr (server render, LCP). */
  poster: string;
  /** Telefonda kadrning qaysi qismi ko'rinadi (0…1). */
  focusX?: number;
  className?: string;
  /** Har scroll kadrida ulush (0…1) — matn/rang effektlari uchun. */
  onProgress?: (progress: number) => void;
  /** Film oxirida pastki chet shu rangga eriydi (keyingi bo'lim foni) — chegara sezilmaydi. */
  fadeTo?: string;
  children: ReactNode;
}

const HEADER = 64;
const CONCURRENCY = 6;

export function ScrollFilm({
  clips,
  widths,
  poster,
  focusX = 0.5,
  className = "",
  onProgress,
  fadeTo,
  children,
}: ScrollFilmProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(onProgress);

  useEffect(() => {
    progressRef.current = onProgress;
  });

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!root || !canvas || !ctx) return;

    const width = window.innerWidth < 768 ? widths[0] : widths[1];
    const sources: string[] = [];
    for (const clip of clips) {
      for (let i = 0; i < clip.frames; i += 1) sources.push(filmFrameSrc(clip.name, width, i));
    }
    const total = sources.length;
    const images: (HTMLImageElement | null)[] = new Array(total).fill(null);
    const loaded: boolean[] = new Array(total).fill(false);
    let alive = true;
    let raf = 0;
    let shown = -1;
    let current = 0;
    let target = 0;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      shown = -1;
      schedule();
    };

    const drawFrame = (index: number, alpha: number) => {
      const img = images[index];
      if (!img) return;
      const r = coverRect(
        img.naturalWidth,
        img.naturalHeight,
        canvas.width,
        canvas.height,
        canvas.width < canvas.height ? focusX : 0.5,
      );
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    };

    const draw = () => {
      raf = 0;
      // Inersiya: kadr scroll'ga yumshoq yetib oladi (g'ildirak "zinapoyasi" sezilmaydi)
      const diff = target - current;
      current = reduced || Math.abs(diff) > total * 0.25 ? target : current + diff * 0.2;
      if (Math.abs(target - current) < 0.01) current = target;
      const base = Math.floor(current);
      const frac = current - base;
      const a = nearestLoaded(loaded, base);
      if (a < 0) return;
      const b = base + 1 < total && loaded[base + 1] && a === base ? base + 1 : -1;
      const key = b >= 0 ? a + frac : a;
      if (key !== shown) {
        drawFrame(a, 1);
        if (b >= 0 && frac > 0.02) drawFrame(b, frac);
        shown = key;
      }
      if (current !== target) schedule();
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const onScroll = () => {
      const rect = root.getBoundingClientRect();
      const range = root.offsetHeight - (window.innerHeight - HEADER);
      const progress = range > 0 ? Math.min(Math.max((HEADER - rect.top) / range, 0), 1) : 0;
      progressRef.current?.(progress);
      if (fadeRef.current) {
        const t = Math.min(Math.max((progress - 0.9) / 0.1, 0), 1);
        fadeRef.current.style.opacity = (t * t * (3 - 2 * t)).toFixed(3);
      }
      target = frameAt(progress, total);
      schedule();
    };

    // Kadrlarni navbat bilan yuklash (bir vaqtda bir nechta)
    const queue = loadOrder(total);
    let next = 0;
    const pump = () => {
      if (!alive || next >= queue.length) return;
      const index = queue[next] ?? 0;
      next += 1;
      const img = new Image();
      img.decoding = "async";
      img.src = sources[index] ?? "";
      img
        .decode()
        .then(() => {
          if (!alive) return;
          images[index] = img;
          loaded[index] = true;
          // Hozir ko'rinishi kerak bo'lgan kadr yaqinida bo'lsa — qayta chizish
          if (Math.abs(index - target) < 9 || shown < 0) {
            shown = -1;
            schedule();
          }
        })
        .catch(() => undefined)
        .finally(pump);
    };

    // Uzoqda bo'lsa yuklamaymiz; yaqinlashganda boshlanadi
    let started = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        for (let i = 0; i < CONCURRENCY; i += 1) pump();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(root);

    resize();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", resize);
    const ro = new ResizeObserver(() => onScroll());
    ro.observe(document.body);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
    };
  }, [clips, widths, focusX]);

  const layer = "sticky top-16 h-[calc(100svh-4rem)]";
  return (
    <div ref={rootRef} className={`relative isolate ${className}`}>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
        <div className={`${layer} overflow-hidden bg-ink`}>
          {/* Birinchi kadr — JS'siz va yuklanguncha ham ko'rinadi */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={poster}
            alt=""
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover"
            style={{ objectPosition: `${focusX * 100}% 50%` }}
          />
          <canvas ref={canvasRef} className="absolute inset-0 size-full" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(11_12_14/0.72)_0%,rgb(11_12_14/0.25)_45%,transparent_70%),linear-gradient(0deg,rgb(11_12_14/0.7)_0%,transparent_40%)]" />
          <div className="film-grain absolute -inset-[4%]" />
          {fadeTo ? (
            <div
              ref={fadeRef}
              className="absolute inset-0"
              style={{
                opacity: 0,
                backgroundImage: `linear-gradient(to bottom, transparent 35%, ${fadeTo} 100%)`,
              }}
            />
          ) : null}
        </div>
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
