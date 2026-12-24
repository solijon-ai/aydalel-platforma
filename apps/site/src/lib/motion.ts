/**
 * Faqat brauzerda: harakat va grafika imkoniyatlari (gidratsiyadan keyin chaqiriladi;
 * serverda `useSyncExternalStore` ning server qiymati ishlatiladi).
 */

import { viewerAutoLoad } from "./film";

/** 3D ko'rgich o'zi yuklansinmi (aks holda rasm + tugma) — `viewerAutoLoad` qoidasi bo'yicha. */
export function autoLoad3d(): boolean {
  return viewerAutoLoad(filmHints());
}

/** Kuchsiz qurilma, trafikni tejash yoki kichik ekran — soddaroq vizual (DPR 1). */
export function isLowPower(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return (
    Boolean(connection?.saveData) ||
    (navigator.hardwareConcurrency ?? 8) <= 4 ||
    window.matchMedia("(max-width: 639px)").matches
  );
}

/** Film zichligini tanlash uchun qurilma/tarmoq signallari (`filmTier` ga beriladi). */
export function filmHints(): {
  saveData: boolean;
  effectiveType: string | undefined;
  reducedMotion: boolean;
  cores: number | undefined;
  memoryGb: number | undefined;
  narrow: boolean;
  downlinkMbps: number | undefined;
} {
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    deviceMemory?: number;
  };
  return {
    saveData: Boolean(nav.connection?.saveData),
    effectiveType: nav.connection?.effectiveType,
    downlinkMbps: nav.connection?.downlink,
    reducedMotion: prefersReducedMotion(),
    cores: navigator.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    narrow: window.matchMedia("(max-width: 767px)").matches,
  };
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let webglCache: boolean | null = null;

/** WebGL bor-yo'qligi (bir marta tekshiriladi, kontekst darhol bo'shatiladi). */
export function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    webglCache = Boolean(gl);
    if (gl) gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}

/** 3D sahna: WebGL bor va harakatni kamaytirish so'ralmagan. */
export function canRender3d(): boolean {
  return !prefersReducedMotion() && hasWebGL();
}

export const noopSubscribe = () => () => undefined;
