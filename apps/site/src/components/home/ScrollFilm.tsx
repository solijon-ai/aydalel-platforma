"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import {
  coverRect,
  FILM_TIER_STEP,
  filmFrameSrc,
  filmTier,
  frameAt,
  loadOrder,
  nearestLoaded,
  pickWidth,
  remap,
  sketchCount,
  stageRect,
} from "@/lib/film";
import { filmHints } from "@/lib/motion";

/**
 * Scroll bilan boshqariladigan film: AI video (bitta uzluksiz kadr) WebP kadrlarga ajratilgan,
 * scroll kadrni tanlaydi — oldinga ham, orqaga ham, xohlagan tezlikda. Bir nechta klip ketma-ket
 * ulanadi (har klip oldingisining oxirgi kadridan boshlangan — chok sezilmaydi).
 *
 * Kadrlar yuklanishi: avval har 8-kadr ("eskiz", film darhol scroll'ga javob beradi). Qolgani
 * faqat sahifa yuklanib bo'lgach yoki foydalanuvchi scroll qila boshlagach zichlashadi — birinchi
 * ekran (LCP) bilan raqobatlashmaydi. Zichlik qurilmaga qarab (`filmTier`): trafikni tejash,
 * sekin tarmoq yoki "harakatni kamaytirish"da faqat eskiz; kuchsiz telefonda har 2-kadr.
 * Har doim bitta aniq kadr chiziladi (aralashtirish xiralik beradi).
 * Sahifa ochilganda (scroll'gacha) film "qotib" turmaydi: `loop` — filmning boshidan olingan
 * jonli takroriy video; scroll boshlanishi bilan kanvasdagi filmga eriydi.
 * Yopishqoq kanvas — orqa qatlam; `children` (sarlavha, bosqich matnlari) uning ustidan oqadi.
 */

export interface FilmClip {
  name: string;
  frames: number;
}

/**
 * Tik ekran (telefon) uchun alohida kadrlar: videoning markaziy tik bo'lagi asl o'lchamda
 * (`film-frames.ps1 -Crop`). Keng kadrni telefonda kesib kattalashtirishdan tiniqroq va yengilroq.
 * Kadr soni keng kadrlar bilan bir xil bo'lishi shart (bir xil `timeline`).
 */
export interface FilmTall {
  clips: FilmClip[];
  width: number;
  poster: string;
}

export interface ScrollFilmProps {
  clips: FilmClip[];
  /** Kadr kengliklari (px): telefon uchun kichigi, kompyuter uchun kattasi. */
  widths: [number, number];
  /** Birinchi kadr (server render, LCP). */
  poster: string;
  /** Sahifaning birinchi ekranidagi film (hero): poster yuqori ustuvorlikda yuklanadi. */
  priority?: boolean;
  /** Telefonda kadrning qaysi qismi ko'rinadi (0…1). */
  focusX?: number;
  /** Tik ekran uchun alohida kadrlar (bo'lmasa — keng kadr `focusX` bo'yicha kesiladi). */
  tall?: FilmTall;
  className?: string;
  /** Har scroll kadrida ulush (0…1) — matn/rang effektlari uchun. */
  onProgress?: (progress: number) => void;
  /** Scroll → film xaritasi (`remap`): sahnalar matn bilan bir vaqtda turishi uchun. */
  timeline?: readonly (readonly [number, number])[];
  /** Film oxirida pastki chet shu rangga eriydi (keyingi bo'lim foni) — chegara sezilmaydi. */
  fadeTo?: string;
  /** Scroll'gacha o'ynaydigan jonli halqa (filmning birinchi soniyalari, chokisiz). */
  loop?: string;
  /**
   * "Sahna" rejimi: video — sof rangli fonda bitta obyekt (fon rangi `background` bilan bir xil).
   * Ustida qatlam yo'q, kadr kesilmaydi (telefonda obyekt eniga sig'adi), kompyuterda obyekt
   * matnga joy qoldirib o'ngga suriladi; scroll'gacha obyekt havoda sekin suzadi.
   */
  stage?: {
    background: string;
    shiftX?: number;
    scale?: number;
    /** Telefonda kadrning eniga sig'adigan markaziy qismi (keng obyekt — kattaroq qiymat). */
    focusW?: number;
  };
  children: ReactNode;
}

const HEADER = 64;
const CONCURRENCY = 8;

export function ScrollFilm({
  clips,
  widths,
  poster,
  priority = false,
  focusX = 0.5,
  tall,
  className = "",
  onProgress,
  timeline,
  fadeTo,
  loop,
  stage,
  children,
}: ScrollFilmProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stageBg = stage?.background;
  const shiftX = stage?.shiftX ?? 0.12;
  const wideScale = stage?.scale ?? 1;
  const focusW = stage?.focusW ?? 0.64;
  const progressRef = useRef(onProgress);
  // Ekran tik ↔ yotiq almashsa (telefon burilsa) — boshqa kadrlar to'plami kerak
  const [orientation, setOrientation] = useState(0);
  const timelineRef = useRef(timeline);

  useEffect(() => {
    progressRef.current = onProgress;
    timelineRef.current = timeline;
  });

  useEffect(() => {
    if (!tall) return;
    const mql = window.matchMedia("(orientation: portrait)");
    const onChange = () => setOrientation((n) => n + 1);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [tall]);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!root || !canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Tik ekranda — alohida tik kadrlar (bo'lsa); aks holda ekran eniga yetadigan eng kichik o'lcham
    const useTall = Boolean(tall) && canvas.clientWidth < canvas.clientHeight;
    const set = useTall && tall ? tall.clips : clips;
    // Sahna rejimida (bosh sahifa) obyekt ekrandan kichik chiziladi — avvalgi oddiy qoida
    const width =
      useTall && tall
        ? tall.width
        : stageBg
          ? window.innerWidth < 768
            ? widths[0]
            : widths[1]
          : pickWidth(widths, window.innerWidth, dpr);
    const frameFocus = useTall ? 0.5 : focusX;
    const sources: string[] = [];
    for (const clip of set) {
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

    // Film o'lchamlari CSS o'zgaruvchilarida: matnlar (`.film-chapter`) aynan film ulushi `--p` da
    // ekranda turadi — hero balandligi, ekran o'lchami va manzil satri qanday bo'lmasin
    const measure = () => {
      const box = window.innerHeight - HEADER;
      root.style.setProperty("--film-range", `${Math.max(root.offsetHeight - box, 0)}px`);
      root.style.setProperty("--film-box", `${box}px`);
      const track = root.querySelector<HTMLElement>("[data-film-track]");
      if (track) {
        const lead = track.getBoundingClientRect().top - root.getBoundingClientRect().top;
        root.style.setProperty("--film-lead", `${lead}px`);
      }
    };

    // Kanvas piksellari kadrning ko'rinadigan qismidan ko'p bo'lmaydi: 1280 px kadrni 2880 px
    // kanvasga har scroll'da chizish — ortiqcha ish (ekranda baribir shu tiniqlik); kattalashtirishni
    // brauzer CSS orqali GPU'da bepul qiladi. Sahna rejimida (fon bilan) — to'liq DPR.
    let frameW = 0;
    let frameH = 0;
    const resize = () => {
      measure();
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      let k = dpr;
      if (!stageBg && frameW && frameH && cw && ch) {
        const visible = coverRect(frameW, frameH, cw, ch).sw;
        k = Math.min(dpr, Math.max(visible / cw, 0.5));
      }
      canvas.width = Math.round(cw * k);
      canvas.height = Math.round(ch * k);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      shown = -1;
      schedule();
    };

    const drawFrame = (index: number) => {
      const img = images[index];
      if (!img) return;
      if (stageBg) {
        ctx.fillStyle = stageBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const s = stageRect(
          img.naturalWidth,
          img.naturalHeight,
          canvas.width,
          canvas.height,
          shiftX,
          0.2,
          focusW,
          wideScale,
        );
        ctx.drawImage(img, s.dx, s.dy, s.dw, s.dh);
        // Kadr cheti ekran ichida qolsa — fon rangiga yumshoq eritiladi: obyekt kadr chegarasidan
        // o'tganda keskin "kesilgan" chiziq ko'rinmaydi
        const W = canvas.width;
        const H = canvas.height;
        const fade = (x0: number, y0: number, x1: number, y1: number) => {
          const g = ctx.createLinearGradient(x0, y0, x1, y1);
          g.addColorStop(0, stageBg);
          g.addColorStop(1, `${stageBg}00`);
          ctx.fillStyle = g;
          if (y0 === y1) ctx.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), H);
          else ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
        };
        const fy = s.dh * 0.22;
        const fx = s.dw * 0.12;
        if (s.dy > 0.5) fade(0, s.dy, 0, s.dy + fy);
        if (s.dy + s.dh < H - 0.5) fade(0, s.dy + s.dh, 0, s.dy + s.dh - fy);
        if (s.dx > 0.5) fade(s.dx, 0, s.dx + fx, 0);
        if (s.dx + s.dw < W - 0.5) fade(s.dx + s.dw, 0, s.dx + s.dw - fx, 0);
        return;
      }
      const r = coverRect(
        img.naturalWidth,
        img.naturalHeight,
        canvas.width,
        canvas.height,
        canvas.width < canvas.height ? frameFocus : 0.5,
      );
      ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
    };

    const draw = () => {
      raf = 0;
      // Inersiya: kadr scroll'ga yumshoq yetib oladi (g'ildirak "zinapoyasi" sezilmaydi)
      const diff = target - current;
      // Sahifa scroll'i allaqachon silliq (Lenis) — bu yerda faqat yengil qo'shimcha inersiya
      current = reduced || Math.abs(diff) > total * 0.25 ? target : current + diff * 0.35;
      if (Math.abs(target - current) < 0.01) current = target;
      const a = nearestLoaded(loaded, current);
      if (a < 0) return;
      if (a !== shown) {
        drawFrame(a);
        shown = a;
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
      // Jonli halqa: sahifa tepasida o'ynaydi, scroll boshlanishi bilan filmga eriydi
      const video = loopRef.current;
      if (video) {
        const show = 1 - Math.min(Math.max((progress - 0.004) / 0.03, 0), 1);
        video.style.opacity = show.toFixed(3);
        if (show <= 0 && !video.paused) video.pause();
        else if (show > 0 && video.paused && !reduced) void video.play().catch(() => undefined);
      }
      // Sahna: sahifa tepasida obyekt havoda sekin suzadi; scroll boshlanishi bilan to'xtaydi
      stageRef.current?.classList.toggle("levitate", progress < 0.008 && !reduced);
      target = frameAt(remap(progress, timelineRef.current), total);
      // Foydalanuvchi filmni aylantira boshladi — to'liq kadrlar kerak
      if (progress > 0.004) densify();
      schedule();
    };

    // Kadrlarni navbat bilan yuklash (bir vaqtda bir nechta). `limit` — hozircha ruxsat etilgan
    // qism: avval faqat eskiz, `densify()` dan keyin — qurilma darajasiga mos to'liq navbat.
    const queue = loadOrder(total, FILM_TIER_STEP[filmTier(filmHints())]);
    let limit = Math.min(sketchCount(total), queue.length);
    let next = 0;
    let running = 0;
    let started = false;
    const fill = () => {
      while (alive && started && running < CONCURRENCY && next < limit) loadNext();
    };
    const loadNext = () => {
      const index = queue[next] ?? 0;
      next += 1;
      running += 1;
      const img = new Image();
      img.decoding = "async";
      img.src = sources[index] ?? "";
      img
        .decode()
        .then(() => {
          if (!alive) return;
          images[index] = img;
          loaded[index] = true;
          if (!frameW) {
            frameW = img.naturalWidth;
            frameH = img.naturalHeight;
            resize();
          }
          // Hozir ko'rinishi kerak bo'lgan kadr yaqinida bo'lsa — qayta chizish
          if (Math.abs(index - target) < 9 || shown < 0) {
            shown = -1;
            schedule();
          }
        })
        .catch(() => undefined)
        .finally(() => {
          running -= 1;
          fill();
        });
    };
    const densify = () => {
      if (limit === queue.length) return;
      limit = queue.length;
      fill();
    };
    // Zichlash: sahifa to'liq yuklangach (bo'sh vaqtda) yoki birinchi scroll'da
    let idleTimer = 0;
    const onLoaded = () => {
      idleTimer = window.setTimeout(densify, 1200);
    };
    if (document.readyState === "complete") onLoaded();
    else window.addEventListener("load", onLoaded, { once: true });

    // Uzoqda bo'lsa yuklamaymiz; yaqinlashganda boshlanadi
    const observer = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        fill();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(root);

    resize();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", resize);
    const ro = new ResizeObserver(() => {
      measure();
      onScroll();
    });
    ro.observe(document.body);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(idleTimer);
      window.removeEventListener("load", onLoaded);
      observer.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
    };
  }, [clips, widths, focusX, tall, orientation, stageBg, shiftX, wideScale, focusW]);

  const layer = "sticky top-16 h-[calc(100svh-4rem)]";
  if (stage) {
    return (
      <div
        ref={rootRef}
        className={`relative isolate ${className}`}
        style={{ backgroundColor: stage.background }}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
          <div className={`${layer} overflow-hidden`} style={{ backgroundColor: stage.background }}>
            <div ref={stageRef} className="absolute inset-0">
              {/* Birinchi kadr — kanvas bilan bir xil joylashuv (JS'siz ham ko'rinadi) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={poster}
                alt=""
                fetchPriority={priority ? "high" : "low"}
                loading={priority ? "eager" : "lazy"}
                decoding="async"
                className="stage-poster absolute max-w-none"
                style={
                  {
                    "--shift": `${shiftX * 100}%`,
                    "--scale": wideScale,
                    "--focus": focusW,
                  } as CSSProperties
                }
              />
              <canvas ref={canvasRef} className="absolute inset-0 size-full" />
            </div>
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
  return (
    <div ref={rootRef} className={`relative isolate ${className}`}>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
        <div className={`${layer} overflow-hidden bg-ink`}>
          {/* Birinchi kadr — JS'siz va yuklanguncha ham ko'rinadi (tik ekranda — tik kadr) */}
          <picture>
            {tall ? <source media="(orientation: portrait)" srcSet={tall.poster} /> : null}
            <img
              src={poster}
              alt=""
              fetchPriority={priority ? "high" : "low"}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              className="absolute inset-0 size-full object-cover"
              style={{ objectPosition: `${focusX * 100}% 50%` }}
            />
          </picture>
          <canvas ref={canvasRef} className="absolute inset-0 size-full" />
          {loop ? (
            <video
              ref={loopRef}
              src={loop}
              poster={poster}
              muted
              loop
              playsInline
              autoPlay
              preload="auto"
              className="absolute inset-0 size-full object-cover"
              style={{ objectPosition: `${focusX * 100}% 50%` }}
            />
          ) : null}
          {/* Matn o'qilishi uchun yengil qorayish: faqat chap va pastki chetda */}
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(11_12_14/0.55)_0%,rgb(11_12_14/0.12)_40%,transparent_60%),linear-gradient(0deg,rgb(11_12_14/0.45)_0%,transparent_30%)]" />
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
