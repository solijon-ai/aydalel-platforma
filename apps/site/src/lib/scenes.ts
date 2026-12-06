/**
 * "Xona to'ladi" sahnalari: bo'sh xona scroll bilan ko'z oldida tayyor bo'ladi (pol, devorlar,
 * mebel), oxirida har bir buyum ustida narx nuqtasi. Film dvigateli — `ScrollFilm` (bosh sahifa
 * filmlari bilan bir xil), narxlar — jonli katalog API'sidan (bu yerda faqat SKU va joy).
 *
 * Hozircha (PoC) sahna ma'lumoti shu faylda; keyingi qadam — `site_scenes` jadvali (RLS) va
 * paneldan yuklash: video → worker kadrlarga bo'ladi, nuqtalar kadr ustiga bosib qo'yiladi.
 */

import type { FilmClip } from "@/components/home/ScrollFilm";

export interface SceneHotspot {
  /** Mahsulot SKU'si: mebel xonasidan yoki asosiy katalogdan (granit pol) narxi olinadi. */
  sku: string;
  /** Oxirgi kadrdagi joy, kadr o'lchamiga nisbatan (0…1). */
  x: number;
  y: number;
}

export interface RoomScene {
  /** "Mening mebelim" xonasi kodi (`furniture_nodes.code`): mebel narxlari va to'plam. */
  room: string;
  clips: FilmClip[];
  widths: [number, number];
  poster: string;
  /** Kadr nisbati (eni / bo'yi). */
  aspect: number;
  /** Telefonda (tik ekran) kadrning qaysi qismi ko'rinadi (0…1). */
  focusX: number;
  /** Scroll → film xaritasi (`remap`). */
  timeline: [number, number][];
  /** Sarlavha va bosqich matnlari turadigan scroll ulushlari. */
  intro: number;
  chapters: number[];
  /** Narx nuqtalari shu scroll ulushidan keyin ko'rinadi (film oxiri). */
  revealAt: number;
  /** Butun xona kartasi (ro'yxat va jami narx) — oxirgi bosqich matni ketgach, nuqtalar ko'rilgandan keyin. */
  summaryAt: number;
  hotspots: SceneHotspot[];
}

/**
 * Yotoqxona (Gemini 3 kalit kadr + Veo 3.1, 2 × 8 s, 720p, chokisiz ulangan, 12 kadr/s):
 * bo'sh beton xona → granit pol yotqiziladi, devorlar va arka tugaydi (film 0–0.5) → gilam,
 * karavot, tumbalar, kreslo, pardalar va qandil o'z joyiga tushadi (0.5–1).
 */
export const ROOM_SCENES: Record<string, RoomScene> = {
  bedroom: {
    room: "bedroom",
    clips: [{ name: "room-bedroom", frames: 190 }],
    widths: [960, 1280],
    poster: "/media/film/room-bedroom/poster.webp",
    aspect: 16 / 9,
    focusX: 0.5,
    timeline: [
      [0, 0],
      [0.1, 0],
      [0.42, 0.5],
      [0.76, 1],
      [1, 1],
    ],
    intro: 0.012,
    chapters: [0.27, 0.58, 0.8],
    revealAt: 0.76,
    summaryAt: 1,
    hotspots: [
      { sku: "DEMO-BED-160", x: 0.5, y: 0.52 },
      { sku: "DEMO-MATTRESS-160", x: 0.6, y: 0.71 },
      { sku: "DEMO-NIGHTSTAND", x: 0.648, y: 0.655 },
      { sku: "KS-3-P", x: 0.86, y: 0.86 },
    ],
  },
};

/** Ekran chetiga yaqin nuqtalar ko'rsatilmaydi (telefonda kadr yon tomonlari kesiladi). */
const EDGE = 0.06;

/**
 * Kadrdagi nisbiy nuqta (0…1) → ekrandagi joy (px), kanvasdagi `object-fit: cover` bilan bir
 * xil: tik ekranda kadrning `focusX` qismi, keng ekranda markazi ko'rinadi. `visible` — nuqta
 * ekran ichida (chetidan uzoqroq) turibdimi.
 */
export function scenePoint(
  x: number,
  y: number,
  aspect: number,
  box: { w: number; h: number },
  focusX = 0.5,
): { left: number; top: number; visible: boolean } {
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
