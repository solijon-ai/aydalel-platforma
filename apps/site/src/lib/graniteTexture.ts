/**
 * Granit teksturasini canvas'da chizish (faqat brauzerda, gidratsiyadan keyin chaqiriladi).
 * Reja `granitePlan` dan (barqaror seed) — rasm yuklanmaydi, tekstura uzluksiz takrorlanadi.
 */

import { granitePlan, type GraniteSpec } from "./stone";

function drawPolygon(ctx: CanvasRenderingContext2D, points: number[], dx: number, dy: number) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) {
    const x = (points[i] ?? 0) + dx;
    const y = (points[i + 1] ?? 0) + dy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Reja bo'yicha chizadi; chetdan chiqqan donalar qarama-qarshi tomonda ham chiziladi. */
export function paintGranite(ctx: CanvasRenderingContext2D, spec: GraniteSpec): void {
  const { size, palette } = spec;
  const plan = granitePlan(spec);
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, size, size);

  for (const cloud of plan.clouds) {
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const x = cloud.x + dx;
        const y = cloud.y + dy;
        if (x + cloud.r < 0 || y + cloud.r < 0 || x - cloud.r > size || y - cloud.r > size)
          continue;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, cloud.r);
        gradient.addColorStop(0, cloud.color);
        gradient.addColorStop(1, `${cloud.color}00`);
        ctx.globalAlpha = cloud.alpha;
        ctx.fillStyle = gradient;
        ctx.fillRect(x - cloud.r, y - cloud.r, cloud.r * 2, cloud.r * 2);
      }
    }
  }

  const margin = spec.grain * 3;
  for (const grain of plan.grains) {
    ctx.globalAlpha = grain.alpha;
    ctx.fillStyle = grain.color;
    const x = grain.points[0] ?? 0;
    const y = grain.points[1] ?? 0;
    const xs = x < margin ? [0, size] : x > size - margin ? [0, -size] : [0];
    const ys = y < margin ? [0, size] : y > size - margin ? [0, -size] : [0];
    for (const dx of xs) for (const dy of ys) drawPolygon(ctx, grain.points, dx, dy);
  }
  ctx.globalAlpha = 1;
}

export function graniteCanvas(spec: GraniteSpec): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = spec.size;
  canvas.height = spec.size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paintGranite(ctx, spec);
  return canvas;
}

const cache = new Map<string, string>();

/** Tekstura `data:` URL ko'rinishida (bir xil parametrlar uchun keshlanadi). */
export function graniteDataUrl(spec: GraniteSpec): string | null {
  const key = JSON.stringify(spec);
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = graniteCanvas(spec);
  if (!canvas) return null;
  let url = canvas.toDataURL("image/webp", 0.86);
  if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", 0.88);
  cache.set(key, url);
  return url;
}

/** Brauzer bo'sh bo'lganda bajarish (bo'lmasa — qisqa kechikish bilan). */
export function whenIdle(task: () => void, timeout = 1200): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 60);
  return () => window.clearTimeout(id);
}

/** Kuchsiz qurilma yoki kichik ekran — soddaroq vizual. */
export function isLowPower(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return (
    Boolean(connection?.saveData) ||
    (navigator.hardwareConcurrency ?? 8) <= 4 ||
    window.matchMedia("(max-width: 639px)").matches
  );
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
