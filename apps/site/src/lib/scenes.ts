/**
 * "Uy quriladi" sahnalari: bo'sh uchastka scroll bilan ko'z oldida tayyor uyga aylanadi, oxirida
 * har bir tosh mahsuloti ustida narx nuqtasi. Film dvigateli — `ScrollFilm` (bosh sahifa
 * filmlari bilan bir xil), narxlar — jonli katalog API'sidan (bu yerda faqat SKU va joy).
 *
 * Hozircha (PoC) sahna ma'lumoti shu faylda; keyingi qadam — `site_scenes` jadvali (RLS) va
 * paneldan yuklash: video → worker kadrlarga bo'ladi, nuqtalar kadr ustiga bosib qo'yiladi.
 */

import type { FilmClip, FilmTall } from "@/components/home/ScrollFilm";

export interface SceneHotspot {
  /** Katalogdagi mahsulot SKU'si: nomi va "...dan" narxi shu yerdan olinadi. */
  sku: string;
  /** Oxirgi kadrdagi joy, kadr o'lchamiga nisbatan (0…1). */
  x: number;
  y: number;
}

/**
 * Tik ekran kadrlari: keng kadrning markaziy bo'lagi (`film-frames.ps1 -Crop`). `x`, `w` —
 * bo'lakning keng kadrdagi chap cheti va eni (ulushda), `aspect` — bo'lakning eni / bo'yi.
 * Nuqtalar keng kadr koordinatasida yoziladi, tik ekranda shu bo'lakka o'giriladi.
 */
export interface SceneTall extends FilmTall {
  crop: { x: number; w: number };
  aspect: number;
}

export interface RoomScene {
  clips: FilmClip[];
  widths: [number, number];
  poster: string;
  /** Kadr nisbati (eni / bo'yi). */
  aspect: number;
  /** Telefonda (tik ekran) kadrning qaysi qismi ko'rinadi (0…1). */
  focusX: number;
  /** Tik ekran uchun alohida (tiniqroq va yengilroq) kadrlar. */
  tall?: SceneTall;
  /** Film qancha scroll davom etadi (svh): uzun bo'lsa film sekin "o'ynaydi". */
  track: number;
  /** Scroll → film xaritasi (`remap`). */
  timeline: [number, number][];
  /** Sarlavha va bosqich matnlari turadigan scroll ulushlari. */
  intro: number;
  chapters: number[];
  /** Narx nuqtalari shu scroll ulushidan keyin ko'rinadi (film oxiri). */
  revealAt: number;
  /** Mahsulotlar ro'yxati kartasi — oxirgi bosqich matni ketgach, nuqtalar ko'rilgandan keyin. */
  summaryAt: number;
  hotspots: SceneHotspot[];
}

/**
 * Uy (Gemini 3 kalit kadr + Veo 3.1, 2 × 8 s, 720p, chokisiz ulangan, 8 kadr/s; videodagi
 * xira o'tish va "arvoh" kadrlari kesilgan — `marketing/reels/out/scene-house-clean.mp4`): beton
 * poydevor → shlakoblok devorlar ko'tariladi (film 0–0.5) → suvoq, tom, qora granit sokol,
 * granit zinapoya va ayvon, bruschatka hovli, bordyurlar va yo'lka (0.5–1).
 */
export const ROOM_SCENES: Record<string, RoomScene> = {
  house: {
    clips: [{ name: "scene-house", frames: 121 }],
    widths: [960, 1280],
    poster: "/media/film/scene-house/poster.webp",
    aspect: 16 / 9,
    focusX: 0.5,
    // 1280×720 videoning markaziy 600×720 bo'lagi (x = 340 px)
    tall: {
      clips: [{ name: "scene-house-tall", frames: 121 }],
      width: 600,
      poster: "/media/film/scene-house-tall/poster.webp",
      crop: { x: 340 / 1280, w: 600 / 1280 },
      aspect: 600 / 720,
    },
    track: 400,
    timeline: [
      [0, 0],
      [0.05, 0],
      [0.4, 0.5],
      [0.72, 1],
      [1, 1],
    ],
    intro: 0.012,
    chapters: [0.24, 0.52, 0.76],
    revealAt: 0.72,
    summaryAt: 1,
    hotspots: [
      // Devor ichida — shlakoblok (suvoq ostida)
      { sku: "SHB-390", x: 0.395, y: 0.42 },
      { sku: "BD-3", x: 0.26, y: 0.57 },
      { sku: "KS-A-P-3", x: 0.59, y: 0.575 },
      { sku: "ZP-KS-A-3", x: 0.51, y: 0.65 },
      { sku: "BRD-G-300x150", x: 0.12, y: 0.68 },
      { sku: "VBR-200x100", x: 0.83, y: 0.74 },
      { sku: "BR-G-6", x: 0.45, y: 0.78 },
    ],
  },
};

/** Ekran chetiga yaqin nuqtalar ko'rsatilmaydi (telefonda kadr yon tomonlari kesiladi). */
const EDGE = 0.06;

/**
 * Kadrdagi nisbiy nuqta (0…1) → ekrandagi joy (px), kanvasdagi `object-fit: cover` bilan bir
 * xil: tik ekranda kadrning `focusX` qismi (yoki alohida tik kadr), keng ekranda markazi
 * ko'rinadi. `visible` — nuqta ekran ichida (chetidan uzoqroq) turibdimi.
 */
export function scenePoint(
  x: number,
  y: number,
  aspect: number,
  box: { w: number; h: number },
  focusX = 0.5,
  tall?: Pick<SceneTall, "crop" | "aspect">,
): { left: number; top: number; visible: boolean } {
  // Tik ekranda tik kadr bo'lsa — nuqta shu bo'lak koordinatasiga o'giriladi, bo'lak markazdan
  if (tall && box.w < box.h) {
    x = (x - tall.crop.x) / tall.crop.w;
    aspect = tall.aspect;
    focusX = 0.5;
  }
  const scale = Math.max(box.w / aspect, box.h);
  const focus = box.w < box.h ? focusX : 0.5;
  const sx = (aspect - box.w / scale) * focus;
  const sy = (1 - box.h / scale) * 0.5;
  const left = (x * aspect - sx) * scale;
  const top = (y - sy) * scale;
  const visible =
    left > box.w * EDGE && left < box.w * (1 - EDGE) && top > box.h * 0.1 && top < box.h * 0.92;
  return { left, top, visible };
}
