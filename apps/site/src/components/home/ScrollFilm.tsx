"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import {
  coverRect,
  densityStep,
  FILM_TIER_STEP,
  filmAutoStart,
  filmFrameSrc,
  filmTier,
  frameAt,
  loadOrder,
  markerOpacity,
  markerPoint,
  nearestLoaded,
  pickWidth,
  remap,
  sketchCount,
  stageRect,
  type FilmMarkerLabel,
} from "@/lib/film";
import { filmHints } from "@/lib/motion";

/**
 * Scroll bilan boshqariladigan film: AI video (bitta uzluksiz kadr) WebP kadrlarga ajratilgan,
 * scroll kadrni tanlaydi — oldinga ham, orqaga ham, xohlagan tezlikda. Bir nechta klip ketma-ket
 * ulanadi (har klip oldingisining oxirgi kadridan boshlangan — chok sezilmaydi).
 *
 * Kadrlar yuklanishi: avval har 8-kadr ("eskiz", film darhol scroll'ga javob beradi) — faqat
 * foydalanuvchining birinchi harakatidan keyin (kompyuterda yaxshi aloqada jimlikdan keyin ham).
 * Qolgani faqat film haqiqatan aylantirilganda zichlashadi — sahifani ochib qo'ygan odamga butun
 * film yuklanmaydi va birinchi ekran (LCP) bilan raqobatlashmaydi. Zichlik qurilma va tarmoqqa
 * qarab (`filmTier`): trafikni tejash, sekin aloqa (< 1 Mbit/s) yoki "harakatni kamaytirish"da
 * faqat eskiz; telefon yoki < 2 Mbit/s aloqada har 2-kadr.
 * Scroll kadrlar orasida to'xtasa, ikki qo'shni kadr aralashtirib chiziladi — film "rasmlar
 * ketma-ketligi"dek sakramaydi.
 * Kadrlar siqilgan holda (Blob) saqlanadi va faqat joriy kadr atrofidagi "oyna" `ImageBitmap` ga
 * fonda (asosiy oqimdan tashqarida) ochiladi: `<img>` ni kanvasga chizish brauzerni har safar
 * kadrni asosiy oqimda qayta decode qilishga majburlaydi (telefonda bitta kadr ~15 ms — scroll
 * qotadi), oynadan chiqqan bitmaplar xotiradan bo'shatiladi.
 * Sahna rejimida `markers` — texnika va odamlar ustidagi yorliqlar (kadrdagi nuqtaga yopishadi,
 * kamera yaqinlashuvi `push` ga ergashadi).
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
  /** Sahna rejimida kadrdagi nuqtalarga yopishgan yorliqlar (dekorativ — matn bobda ham bor). */
  markers?: FilmMarkerLabel[];
  /** Film yig'ilganda kamera yaqinlashuvi (0.1 — oxirida 10%). */
  push?: number;
  children: ReactNode;
}

const HEADER = 64;
/** Bir vaqtda yuklanadigan kadrlar (tarmoq) va fonda ochiladigan kadrlar (decode). */
const CONCURRENCY = 6;
const DECODERS = 3;

/** Chizishga tayyor kadr: `ImageBitmap` (asosiy yo'l) yoki eski brauzerlarda `<img>`. */
type Frame = ImageBitmap | HTMLImageElement;

function frameSize(frame: Frame): [number, number] {
  return frame instanceof HTMLImageElement
    ? [frame.naturalWidth, frame.naturalHeight]
    : [frame.width, frame.height];
}

function releaseFrame(frame: Frame) {
  if (!(frame instanceof HTMLImageElement)) frame.close();
}

/** Siqilgan kadrni fonda ochish; `createImageBitmap` yo'q bo'lsa — `<img>.decode()`. */
async function decodeFrame(blob: Blob): Promise<Frame> {
  if (typeof createImageBitmap === "function") return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
  markers,
  push = 0,
  children,
}: ScrollFilmProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<HTMLDivElement>(null);
  const markerData = useRef(markers);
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
    markerData.current = markers;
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

    // Telefonda kanvas DPR 1.5 dan oshmaydi: 960 px kadr baribir shu tiniqlikda, piksellar esa
    // 2× DPR'dagidan ~1.8 baravar kam (har scroll kadrida chiziladi)
    const narrow = window.matchMedia("(max-width: 767px)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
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
    // `blobs` — yuklangan (siqilgan) kadrlar; `frames` — chizishga tayyor (ochilgan) oyna
    const blobs: (Blob | null)[] = new Array(total).fill(null);
    const frames = new Map<number, Frame>();
    const ready: boolean[] = new Array(total).fill(false);
    const decoding = new Set<number>();
    const tier = filmTier(filmHints());
    const step = FILM_TIER_STEP[tier];
    // Oyna: joriy kadrdan har tomonga shuncha kadr ochiq turadi (telefonda kamroq — xotira)
    const reach = (narrow ? 12 : 24) * step;
    const keep = reach + 6 * step;
    let lastTarget = 0;
    // Film ekranga yaqinmi (IntersectionObserver): uzoqda kadrlar ochilmaydi
    let near = false;
    let alive = true;
    let raf = 0;
    let shown = -1;
    let current = 0;
    let target = 0;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Telefonda (tik ekran) bob matnlari obyekt ustidan o'tayotganda so'nadi: matn joyi CSS
    // formulasidan ma'lum (`.film-chapter`), shuning uchun layout o'qilmaydi — faqat hisob
    // Hero matni ham (`.hero-copy`, film boshida — ulush 0) tosh ustiga chiqqanda so'nadi
    const chapters = [
      ...Array.from(root.querySelectorAll<HTMLElement>(".film-chapter:not(.film-top)")).map(
        (el) => ({ el, p: parseFloat(el.style.getPropertyValue("--p")), from: 0.1, o: 1 }),
      ),
      ...Array.from(root.querySelectorAll<HTMLElement>(".hero-copy")).map((el) => ({
        el,
        p: 0,
        from: 0.06,
        o: 1,
      })),
    ];
    let rangePx = 0;
    let boxPx = 0;
    let portrait = false;
    // Film o'lchamlari CSS o'zgaruvchilarida: matnlar (`.film-chapter`) aynan film ulushi `--p` da
    // ekranda turadi — hero balandligi, ekran o'lchami va manzil satri qanday bo'lmasin
    const measure = () => {
      const box = window.innerHeight - HEADER;
      rangePx = Math.max(root.offsetHeight - box, 0);
      boxPx = box;
      portrait = window.innerWidth / Math.max(window.innerHeight, 1) < 1.2;
      root.style.setProperty("--film-range", `${rangePx}px`);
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
    // Oxirgi chizilgan kadrning kanvasdagi o'rni (sahna rejimi) — yorliqlar shunga tayanadi
    let rect: { dx: number; dy: number; dw: number; dh: number } | null = null;
    const resize = () => {
      measure();
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      let k = dpr;
      if (!stageBg && frameW && frameH && cw && ch) {
        const visible = coverRect(frameW, frameH, cw, ch).sw;
        k = Math.min(dpr, Math.max(visible / cw, 0.5));
      }
      const w = Math.round(cw * k);
      const h = Math.round(ch * k);
      // Telefonda manzil satri yashirinib-chiqqanda `resize` keladi, kanvas o'lchami esa (svh)
      // o'zgarmaydi: `canvas.width` ni qayta berish kanvasni tozalab, xotirani qayta ajratadi
      if (w === canvas.width && h === canvas.height) return;
      canvas.width = w;
      canvas.height = h;
      labelWidths = [];
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = narrow ? "medium" : "high";
      shown = -1;
      schedule();
    };

    // `mix` > 0 — keyingi kadr (`next`) shu ulushda ustidan chiziladi: kadrlar orasidagi
    // oraliq holat ko'rinadi, scroll sekin bo'lsa ham film "rasmlar ketma-ketligi"dek sakramaydi
    const drawFrame = (index: number, next = -1, mix = 0) => {
      const img = frames.get(index);
      if (!img) return;
      const [imgW, imgH] = frameSize(img);
      const over = mix > 0 && next >= 0 ? frames.get(next) : undefined;
      if (stageBg) {
        ctx.fillStyle = stageBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const s = stageRect(
          imgW,
          imgH,
          canvas.width,
          canvas.height,
          shiftX,
          0.2,
          focusW,
          wideScale,
        );
        ctx.drawImage(img, s.dx, s.dy, s.dw, s.dh);
        rect = s;
        if (over) {
          ctx.globalAlpha = mix;
          ctx.drawImage(over, s.dx, s.dy, s.dw, s.dh);
          ctx.globalAlpha = 1;
        }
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
        imgW,
        imgH,
        canvas.width,
        canvas.height,
        canvas.width < canvas.height ? frameFocus : 0.5,
      );
      ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
      if (over) {
        ctx.globalAlpha = mix;
        ctx.drawImage(over, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
      }
    };

    const draw = () => {
      raf = 0;
      applyUi();
      // Inersiya: kadr scroll'ga yumshoq yetib oladi (g'ildirak "zinapoyasi" sezilmaydi)
      const diff = target - current;
      // Sahifa scroll'i allaqachon silliq (Lenis) — bu yerda faqat yengil qo'shimcha inersiya
      current = reduced || Math.abs(diff) > total * 0.25 ? target : current + diff * 0.35;
      if (Math.abs(target - current) < 0.01) current = target;
      // Ikki qo'shni kadr yuklangan bo'lsa — ular aralashtiriladi (16 pog'ona), aks holda eng yaqini
      const lo = Math.floor(current);
      const frac = current - lo;
      const blend = !reduced && frac > 0.03 && frac < 0.97 && ready[lo] && ready[lo + 1];
      const a = blend ? lo : nearestLoaded(ready, current);
      if (a < 0) return;
      const mix = blend ? Math.round(frac * 16) / 16 : 0;
      const key = a + mix;
      if (key !== shown) {
        drawFrame(a, a + 1, mix);
        shown = key;
      }
      placeMarkers();
      if (current !== target) schedule();
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    // Yorliqlar: kadrdagi nuqta → ekran (CSS px); ekran chetidan chiqib ketmaydi. Yorliq eni bir
    // marta o'lchanadi (har kadrda `offsetWidth` o'qish — majburiy layout, scroll qotadi)
    let labelWidths: number[] = [];
    const placeMarkers = () => {
      const box = markersRef.current;
      const list = markerData.current;
      if (!box || !list?.length || !rect || !canvas.width) return;
      const f = total > 1 ? current / (total - 1) : 0;
      const k = canvas.clientWidth / canvas.width;
      const W = canvas.clientWidth;
      for (let i = 0; i < list.length; i += 1) {
        const m = list[i]!;
        const el = box.children[i] as HTMLElement | undefined;
        if (!el) continue;
        const o = markerOpacity(f, m.from, m.to);
        el.style.opacity = o.toFixed(3);
        // Yashirin yorliqning to'xtovsiz "puls" animatsiyasi ham to'xtaydi
        el.classList.toggle("is-on", o > 0);
        if (o <= 0) continue;
        const pt = markerPoint(m.x, m.y, push, f);
        const x = (rect.dx + pt.x * rect.dw) * k;
        const y = (rect.dy + pt.y * rect.dh) * k;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        const label = el.lastElementChild as HTMLElement | null;
        if (label) {
          const w = (labelWidths[i] ||= label.offsetWidth);
          const shift = Math.min(Math.max(-w / 2, 8 - x), W - 8 - x - w);
          label.style.transform = `translateX(${shift.toFixed(1)}px)`;
        }
      }
    };

    // Scroll hodisasida faqat O'QISH (o'lcham, ulush); DOM'ga yozish — keyingi rAF'da (`applyUi`).
    // Hodisa ichida yozish sahifadagi boshqa scroll tinglovchilarini (GSAP ScrollTrigger) majburiy
    // layout'ga olib keladi — telefonda bu har scroll'da o'nlab millisekund. Film ekrandan uzoqda
    // (ulush 0 yoki 1 da qotgan) bo'lsa — hech narsa qilinmaydi.
    let progress = -1;
    let uiProgress = -1;
    const onScroll = () => {
      const rect = root.getBoundingClientRect();
      const range = root.offsetHeight - (window.innerHeight - HEADER);
      const next = range > 0 ? Math.min(Math.max((HEADER - rect.top) / range, 0), 1) : 0;
      if (next === progress) return;
      progress = next;
      target = frameAt(remap(progress, timelineRef.current), total);
      ensureWindow();
      // Foydalanuvchi filmni aylantira boshladi — to'liq kadrlar kerak
      if (progress > 0.004) densify();
      schedule();
    };

    const applyUi = () => {
      if (progress === uiProgress || progress < 0) return;
      uiProgress = progress;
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
      // Bob matni o'z joyidan (ekran pastki qismi) yuqoriga ko'tarilib obyektga yetganda so'nadi
      for (const c of chapters) {
        let o = 1;
        if (stageBg && portrait && !reduced && Number.isFinite(c.p)) {
          const up = (progress - c.p) * rangePx;
          o = 1 - Math.min(Math.max((up - c.from * boxPx) / (0.2 * boxPx), 0), 1);
        }
        if (Math.abs(o - c.o) > 0.01 || (o !== c.o && (o === 0 || o === 1))) {
          c.o = o;
          c.el.style.opacity = o === 1 ? "" : o.toFixed(2);
        }
      }
    };

    // Joriy kadr atrofidagi oynani fonda ochish (avval harakat yo'nalishida), uzoqlarini bo'shatish
    const ensureWindow = () => {
      if (!alive || !near) return;
      const c = Math.round(target);
      const dir = target >= lastTarget ? 1 : -1;
      lastTarget = target;
      for (const [i, frame] of frames) {
        if (Math.abs(i - c) > keep) {
          releaseFrame(frame);
          frames.delete(i);
          ready[i] = false;
        }
      }
      for (let d = 0; d <= reach && decoding.size < DECODERS; d += 1) {
        for (const i of d ? [c + d * dir, c - d * dir] : [c]) {
          if (decoding.size >= DECODERS) break;
          if (i < 0 || i >= total || ready[i] || decoding.has(i)) continue;
          const blob = blobs[i];
          if (blob) startDecode(i, blob);
        }
      }
    };
    const startDecode = (index: number, blob: Blob) => {
      decoding.add(index);
      decodeFrame(blob)
        .then((frame) => {
          if (alive && !frameW) {
            [frameW, frameH] = frameSize(frame);
            resize();
          }
          if (!alive || !near || Math.abs(index - Math.round(target)) > keep) {
            releaseFrame(frame);
            return;
          }
          frames.set(index, frame);
          ready[index] = true;
          // Hozir ko'rinishi kerak bo'lgan kadr yaqinida bo'lsa — qayta chizish
          if (Math.abs(index - target) < 2 * step + 1 || shown < 0) {
            shown = -1;
            schedule();
          }
        })
        .catch(() => undefined)
        .finally(() => {
          decoding.delete(index);
          ensureWindow();
        });
    };

    // Kadrlarni navbat bilan yuklash (bir vaqtda bir nechta). `limit` — hozircha ruxsat etilgan
    // qism: avval faqat eskiz, `densify()` dan keyin — qurilma darajasiga mos to'liq navbat.
    const queue = loadOrder(total, step);
    const sketch = Math.min(sketchCount(total), queue.length);
    let limit = sketch;
    let next = 0;
    let running = 0;
    let started = false;
    // Eskiz kadrlari qanchalik tez kelyapti (haqiqiy aloqa tezligi) — zichlik shunga qarab
    let sketchBytes = 0;
    let sketchStart = 0;
    let sketchMs = 0;
    let sketchDone = 0;
    // Kadrlar sahifaning birinchi ko'rinishi bilan raqobatlashmasin: yuklash sahifa yuklangach,
    // foydalanuvchining birinchi harakatida (scroll, g'ildirak, teginish, klaviatura) boshlanadi.
    // Sichqonchani qimirlatish harakat emas. Jimlikda (2,5 s) faqat `full` darajada (`filmAutoStart`)
    // — va baribir faqat eskiz: to'liq kadrlar faqat film haqiqatan aylantirilganda (`onScroll` →
    // `densify`). Ungacha poster va jonli halqa sahnani to'ldiradi.
    let open = false;
    const fill = () => {
      while (alive && open && started && running < CONCURRENCY && next < limit) loadNext();
    };
    const loadNext = () => {
      const index = queue[next] ?? 0;
      const inSketch = next < sketch;
      next += 1;
      running += 1;
      if (inSketch && !sketchStart) sketchStart = performance.now();
      fetch(sources[index] ?? "")
        .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
        .then((blob) => {
          if (!alive) return;
          blobs[index] = blob;
          if (inSketch) {
            sketchBytes += blob.size;
            sketchDone += 1;
            if (sketchDone === sketch) sketchMs = performance.now() - sketchStart;
          }
          // Oyna ichida bo'lsa — darhol ochiladi
          if (Math.abs(index - target) <= reach || !frameW) ensureWindow();
          if (!frameW && decoding.size === 0) startDecode(index, blob);
        })
        .catch(() => undefined)
        .finally(() => {
          running -= 1;
          fill();
        });
    };
    const densify = () => {
      if (limit > sketch || limit === queue.length) return;
      // Eskiz hali tugamagan bo'lsa — shu paytgacha kelgan kadrlar bo'yicha
      const ms = sketchMs || (sketchStart ? performance.now() - sketchStart : 0);
      const speed = sketchDone >= 4 && ms > 0 ? sketchBytes / ms : null;
      limit = Math.max(loadOrder(total, densityStep(speed, step)).length, sketch);
      fill();
    };
    // Zichlash faqat film aylantirilganda (`onScroll`): sahifani ochib qo'ygan odamga butun film
    // (o'nlab MB) yuklanmaydi
    let gateTimer = 0;
    const GATE_EVENTS = ["scroll", "wheel", "touchstart", "keydown"] as const;
    const openGate = () => {
      if (open || !alive) return;
      open = true;
      window.clearTimeout(gateTimer);
      for (const name of GATE_EVENTS) window.removeEventListener(name, openGate);
      fill();
    };
    const onLoaded = () => {
      if (filmAutoStart(tier)) gateTimer = window.setTimeout(openGate, 2500);
      for (const name of GATE_EVENTS) {
        window.addEventListener(name, openGate, { passive: true, once: true });
      }
    };
    if (document.readyState === "complete") onLoaded();
    else window.addEventListener("load", onLoaded, { once: true });

    // Uzoqda bo'lsa yuklamaymiz: film 3 ekran qolganda (siqilgan) kadrlar yuklana boshlaydi —
    // sekin internetda ham foydalanuvchi yetib kelguncha tayyor bo'lsin
    const prefetch = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        fill();
      },
      { rootMargin: "300% 0px" },
    );
    prefetch.observe(root);
    // Kadrlar esa faqat film yaqinida (1 ekran) ochiladi. Film ekrandan uzoqlashsa — ochilgan kadrlar
    // xotiradan bo'shatiladi (sahifada ikkita film: telefonda ikkalasining oynasini birga ushlab
    // turish ~100 MB), qaytib kelganda qayta ochiladi
    const observer = new IntersectionObserver(
      (entries) => {
        near = entries.some((e) => e.isIntersecting);
        if (!near) {
          for (const frame of frames.values()) releaseFrame(frame);
          frames.clear();
          ready.fill(false);
          shown = -1;
          return;
        }
        ensureWindow();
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
      for (const frame of frames.values()) releaseFrame(frame);
      frames.clear();
      window.clearTimeout(gateTimer);
      for (const name of GATE_EVENTS) window.removeEventListener(name, openGate);
      window.removeEventListener("load", onLoaded);
      observer.disconnect();
      prefetch.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
    };
  }, [clips, widths, focusX, tall, orientation, stageBg, shiftX, wideScale, focusW, push]);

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
            {markers?.length ? (
              <div ref={markersRef} className="absolute inset-0">
                {markers.map((m) => (
                  <div key={m.key} className="film-marker" style={{ opacity: 0 }}>
                    <span className="film-marker-dot" />
                    <span className="film-marker-label">
                      <strong>{m.title}</strong>
                      <span className="film-marker-text"> — {m.text}</span>
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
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
